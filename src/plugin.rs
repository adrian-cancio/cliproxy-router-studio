//! CLIProxy native plugin ABI v1: C entry point and JSON envelopes.

use crate::api;
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use std::ffi::{CStr, c_char, c_void};

const ABI_VERSION: u32 = 1;
const ID: &str = "router-studio";
const PAGE: &str = include_str!("../ui/index.html");
const STYLE: &str = include_str!("../ui/style.css");
const SCRIPT: &str = include_str!("../ui/app.js");
const GRAPH: &str = include_str!("../ui/graph.js");
const LAYOUT: &str = include_str!("../ui/layout.js");
const MANAGE: &str = include_str!("../ui/manage.js");
const FALLBACK: &str = include_str!("../ui/fallback.js");
const PROBE: &str = include_str!("../ui/probe.js");
const LIVE: &str = include_str!("../ui/live.js");
const CSP: &str = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; \
                   img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

#[repr(C)]
pub struct Buffer {
    ptr: *mut u8,
    len: usize,
}

type Call = unsafe extern "C" fn(*const c_char, *const u8, usize, *mut Buffer) -> i32;

#[repr(C)]
pub struct PluginApi {
    abi_version: u32,
    call: Option<Call>,
    free_buffer: Option<unsafe extern "C" fn(*mut c_void, usize)>,
    shutdown: Option<unsafe extern "C" fn()>,
}

/// # Safety
/// `plugin` must be null or point to writable memory for a [`PluginApi`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn cliproxy_plugin_init(_host: *const c_void, plugin: *mut PluginApi) -> i32 {
    if plugin.is_null() {
        return 1;
    }
    // SAFETY: checked non-null; the host owns the struct for this call.
    unsafe {
        plugin.write(PluginApi {
            abi_version: ABI_VERSION,
            call: Some(call),
            free_buffer: Some(free_buffer),
            shutdown: Some(shutdown),
        });
    }
    0
}

unsafe extern "C" fn call(
    method: *const c_char,
    request: *const u8,
    len: usize,
    response: *mut Buffer,
) -> i32 {
    if method.is_null() || response.is_null() {
        return 1;
    }
    // SAFETY: the host passes a NUL-terminated method and `len` readable bytes.
    let (method, request) = unsafe {
        let request: &[u8] = if request.is_null() || len == 0 {
            &[]
        } else {
            std::slice::from_raw_parts(request, len)
        };
        (CStr::from_ptr(method).to_string_lossy(), request)
    };
    // A panic must never unwind into the host.
    let reply = std::panic::catch_unwind(|| dispatch(&method, request))
        .unwrap_or_else(|_| error("plugin_error", "router-studio failed to handle the request"));
    let bytes = reply.to_string().into_bytes().into_boxed_slice();
    let len = bytes.len();
    // SAFETY: `response` is non-null; the host returns the buffer through `free_buffer`.
    unsafe {
        response.write(Buffer {
            ptr: Box::into_raw(bytes).cast::<u8>(),
            len,
        });
    }
    0
}

unsafe extern "C" fn free_buffer(ptr: *mut c_void, len: usize) {
    if !ptr.is_null() {
        // SAFETY: `ptr`/`len` came from `Box::into_raw` in `call`.
        drop(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr.cast::<u8>(), len)) });
    }
}

unsafe extern "C" fn shutdown() {}

fn ok(result: Value) -> Value {
    json!({"ok": true, "result": result})
}

fn error(code: &str, message: &str) -> Value {
    json!({"ok": false, "error": {"code": code, "message": message}})
}

fn http(status: u16, content_type: &str, body: &[u8]) -> Value {
    ok(json!({
        "StatusCode": status,
        "Headers": {
            "Content-Type": [content_type],
            "Cache-Control": ["no-store"],
            "Content-Security-Policy": [CSP],
            "X-Content-Type-Options": ["nosniff"],
            "Referrer-Policy": ["no-referrer"],
        },
        "Body": STANDARD.encode(body),
    }))
}

fn registration() -> Value {
    ok(json!({
        // Schema 6: the host passes response bodies through without HTML-escaping.
        "schema_version": 6,
        "metadata": {
            "Name": "Router Studio",
            "Version": env!("CARGO_PKG_VERSION"),
            "Author": "Adrián Cancio",
            "GitHubRepository": env!("CARGO_PKG_REPOSITORY"),
            "Logo": "",
            "ConfigFields": [],
        },
        "capabilities": {"management_api": true},
    }))
}

fn preview(request: &Value) -> Value {
    let body = request
        .get("Body")
        .and_then(Value::as_str)
        .and_then(|b| STANDARD.decode(b).ok())
        .unwrap_or_default();
    let reply = |status, value: Value| {
        http(
            status,
            "application/json; charset=utf-8",
            value.to_string().as_bytes(),
        )
    };
    // The host has already checked the management key.
    match serde_json::from_slice::<api::Request>(&body) {
        Err(_) => reply(400, json!({"error": "invalid request"})),
        Ok(req) => match api::preview(&req) {
            Ok(res) => reply(200, json!(res)),
            Err(e) => reply(422, json!({"error": e})),
        },
    }
}

fn handle(request: &[u8]) -> Value {
    let request: Value = serde_json::from_slice(request).unwrap_or_default();
    let path = request
        .get("Path")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let method = request
        .get("Method")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let resource = |name: &str| path == format!("/v0/resource/plugins/{ID}/{name}");
    if method == "POST" && path == format!("/v0/management/{ID}/preview") {
        preview(&request)
    } else if resource("ui") {
        http(200, "text/html; charset=utf-8", PAGE.as_bytes())
    } else if resource("style.css") {
        http(200, "text/css; charset=utf-8", STYLE.as_bytes())
    } else if resource("app.js") {
        http(200, "text/javascript; charset=utf-8", SCRIPT.as_bytes())
    } else if resource("graph.js") {
        http(200, "text/javascript; charset=utf-8", GRAPH.as_bytes())
    } else if resource("layout.js") {
        http(200, "text/javascript; charset=utf-8", LAYOUT.as_bytes())
    } else if resource("manage.js") {
        http(200, "text/javascript; charset=utf-8", MANAGE.as_bytes())
    } else if resource("fallback.js") {
        http(200, "text/javascript; charset=utf-8", FALLBACK.as_bytes())
    } else if resource("probe.js") {
        http(200, "text/javascript; charset=utf-8", PROBE.as_bytes())
    } else if resource("live.js") {
        http(200, "text/javascript; charset=utf-8", LIVE.as_bytes())
    } else {
        http(404, "text/plain; charset=utf-8", b"not found")
    }
}

fn dispatch(method: &str, request: &[u8]) -> Value {
    match method {
        "plugin.register" | "plugin.reconfigure" => registration(),
        "management.register" => ok(json!({
            "routes": [{"Method": "POST", "Path": format!("/{ID}/preview")}],
            "resources": [
                {"Path": "/ui", "Menu": "Router Studio", "Description": "Visual router editor"},
                {"Path": "/style.css"},
                {"Path": "/app.js"},
                {"Path": "/graph.js"},
                {"Path": "/layout.js"},
                {"Path": "/manage.js"},
                {"Path": "/fallback.js"},
                {"Path": "/probe.js"},
                {"Path": "/live.js"},
            ],
        })),
        "management.handle" => handle(request),
        _ => error("unknown_method", "unknown method"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn body(reply: &Value) -> String {
        let raw = reply["result"]["Body"].as_str().unwrap_or_default();
        String::from_utf8(STANDARD.decode(raw).unwrap()).unwrap()
    }

    #[test]
    fn declares_management_only() {
        let caps = &dispatch("plugin.register", b"{}")["result"]["capabilities"];
        assert_eq!(*caps, json!({"management_api": true}));
        for method in [
            "model.route",
            "executor.execute",
            "scheduler.pick",
            "request.intercept_before",
        ] {
            assert_eq!(dispatch(method, b"{}")["ok"], false, "{method}");
        }
    }

    #[test]
    fn serves_self_contained_assets_without_data() {
        for (name, kind) in [
            ("ui", "text/html"),
            ("app.js", "text/javascript"),
            ("graph.js", "text/javascript"),
            ("layout.js", "text/javascript"),
            ("manage.js", "text/javascript"),
            ("fallback.js", "text/javascript"),
            ("probe.js", "text/javascript"),
            ("live.js", "text/javascript"),
            ("style.css", "text/css"),
        ] {
            let req = json!({"Method": "GET", "Path": format!("/v0/resource/plugins/{ID}/{name}")});
            let reply = dispatch("management.handle", req.to_string().as_bytes());
            assert_eq!(reply["result"]["StatusCode"], 200, "{name}");
            assert!(
                reply["result"]["Headers"]["Content-Type"][0]
                    .as_str()
                    .unwrap()
                    .starts_with(kind)
            );
            let text = body(&reply);
            // The only URLs are the default address of the user's own proxy and the
            // SVG namespace name, which is never fetched.
            let external = text
                .replace("http://127.0.0.1", "")
                .replace("'http://www.w3.org/2000/svg'", "");
            assert!(
                !external.contains("https://") && !external.contains("http://"),
                "{name} links outside"
            );
        }
    }

    #[test]
    fn preview_over_the_abi() {
        let inner = json!({"yaml": "config-version: 8\n", "ops": []});
        let req = json!({
            "Method": "POST",
            "Path": format!("/v0/management/{ID}/preview"),
            "Body": STANDARD.encode(inner.to_string()),
        });
        let reply = dispatch("management.handle", req.to_string().as_bytes());
        assert_eq!(reply["result"]["StatusCode"], 200);
        let out: Value = serde_json::from_str(&body(&reply)).unwrap();
        assert_eq!(out["changed"], false);
        assert_eq!(out["view"]["routers"], json!([]));
    }
}
