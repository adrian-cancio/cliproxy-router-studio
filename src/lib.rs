//! Router Studio: a CLIProxy management plugin. It serves a page and authenticated
//! preview and traffic routes. Unless live traffic is turned on it never sees a model
//! request; with it, only the host's usage record after each one.

pub mod api;
mod chains;
pub mod config;
pub mod cooling;
pub mod diff;
pub mod edit;
pub mod fallback;
pub mod model;
mod plugin;
pub mod traffic;
pub mod yaml;
