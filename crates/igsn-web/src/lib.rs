use leptos::prelude::*;
use leptos_router::{
    StaticSegment,
    components::{Route, Router, Routes},
};

mod changelog;
mod footer;
mod header;
mod welcome;

use changelog::ChangelogPage;
use footer::Footer;
use header::Header;
use welcome::WelcomePage;

#[component]
pub fn App() -> impl IntoView {
    view! {
        <Router>
            <Header/>
            <main>
                <Routes fallback=|| page_notice("Page not found.")>
                    <Route path=StaticSegment("") view=WelcomePage/>
                    <Route path=StaticSegment("changelog") view=ChangelogPage/>
                </Routes>
            </main>
            <Footer/>
        </Router>
    }
}

fn page_notice(message: &'static str) -> impl IntoView {
    view! {
        <div class="page-notice">
            <p>{message}</p>
        </div>
    }
}

#[cfg(feature = "hydrate")]
#[wasm_bindgen::prelude::wasm_bindgen]
pub fn hydrate() {
    console_error_panic_hook::set_once();
    leptos::mount::hydrate_body(App);
}
