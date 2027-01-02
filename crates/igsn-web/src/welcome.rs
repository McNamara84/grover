use leptos::prelude::*;

/// Step 1 of the metadata assistant. Each placeholder marks where a content component will go.
#[component]
pub(super) fn WelcomePage() -> impl IntoView {
    view! {
        <div class="wizard">
            <nav class="placeholder wizard-nav" aria-label="Metadata assistant">"Metadata Assistant"</nav>
            <div class="wizard-main">
                <div class="placeholder draft-bar">"Draft bar"</div>
                <div class="placeholder welcome-intro">"Intro"</div>
                <div class="placeholder welcome-banner">"Info banner"</div>
                <div class="welcome-overview">
                    <div class="placeholder">"Overview card 1"</div>
                    <div class="placeholder">"Overview card 2"</div>
                    <div class="placeholder">"Overview card 3"</div>
                </div>
                <div class="placeholder welcome-session">"Start a new metadata session"</div>
                <div class="placeholder welcome-resources">"Resources"</div>
            </div>
            <aside class="wizard-context" aria-label="Context">
                <div class="placeholder context-checklist">"Before you start"</div>
                <div class="placeholder context-draft">"Draft in this browser"</div>
            </aside>
            // The stylesheet appends the name of the active layout stage.
            <p class="layout-stage">"Layout stage: "</p>
        </div>
    }
}
