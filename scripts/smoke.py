#!/usr/bin/env python3
"""Load a built library on this machine and speak plugin ABI v1 to it.

    smoke.py <library or release zip>
"""

import base64
import ctypes
import json
import pathlib
import sys
import tempfile
import zipfile


class Buffer(ctypes.Structure):
    _fields_ = [("ptr", ctypes.c_void_p), ("len", ctypes.c_size_t)]


Call = ctypes.CFUNCTYPE(
    ctypes.c_int, ctypes.c_char_p, ctypes.c_char_p, ctypes.c_size_t, ctypes.POINTER(Buffer)
)
Free = ctypes.CFUNCTYPE(None, ctypes.c_void_p, ctypes.c_size_t)


class Api(ctypes.Structure):
    _fields_ = [("abi", ctypes.c_uint32), ("call", Call), ("free", Free), ("shutdown", ctypes.c_void_p)]


def library(path: pathlib.Path, scratch: str) -> pathlib.Path:
    if path.suffix != ".zip":
        return path
    with zipfile.ZipFile(path) as archive:
        name = next(n for n in archive.namelist() if n.startswith("router-studio."))
        return pathlib.Path(archive.extract(name, scratch))


def main() -> None:
    # Windows keeps a loaded library open, so the folder may outlive us.
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as scratch:
        lib = ctypes.CDLL(str(library(pathlib.Path(sys.argv[1]).resolve(), scratch)))
        api = Api()
        assert lib.cliproxy_plugin_init(None, ctypes.byref(api)) == 0
        assert api.abi == 1

        def ask(method: str, body: dict) -> dict:
            raw = json.dumps(body).encode()
            out = Buffer()
            assert api.call(method.encode(), raw, len(raw), ctypes.byref(out)) == 0
            reply = json.loads(ctypes.string_at(out.ptr, out.len))
            api.free(out.ptr, out.len)
            assert reply["ok"], reply
            return reply["result"]

        registered = ask("plugin.register", {})
        assert registered["capabilities"] == {"management_api": True}
        yaml = "config-version: 8\n"
        request = {
            "Method": "POST",
            "Path": "/v0/management/router-studio/preview",
            "Body": base64.b64encode(json.dumps({"yaml": yaml}).encode()).decode(),
        }
        preview = ask("management.handle", request)
        assert preview["StatusCode"] == 200
        assert json.loads(base64.b64decode(preview["Body"]))["yaml"] == yaml
        # Live traffic is opt-in: only then is the usage capability declared.
        opted = ask("plugin.register", {"config_yaml": base64.b64encode(b"traffic: true\n").decode()})
        assert opted["capabilities"] == {"management_api": True, "usage_plugin": True}
        ask("usage.handle", {"Provider": "p", "Model": "m", "Alias": "a", "AuthType": "apikey"})
        print(f"ok - Router Studio {registered['metadata']['Version']} loads and answers")


if __name__ == "__main__":
    main()
