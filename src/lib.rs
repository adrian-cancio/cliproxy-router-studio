//! Router Studio: a management-only CLIProxy plugin. It serves a page and one
//! authenticated preview route. It never sees a model request.

pub mod api;
pub mod config;
pub mod diff;
pub mod edit;
pub mod fallback;
pub mod model;
mod plugin;
pub mod yaml;
