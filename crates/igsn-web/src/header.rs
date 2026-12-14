use leptos::prelude::*;

#[component]
pub(super) fn Header() -> impl IntoView {
    view! {
        <header class="site-header">
            <a class="header-gfz" href="https://www.gfz.de/en/" target="_blank" rel="noopener">
                <picture>
                    <source media="(min-width: 70rem)" srcset="/brand/gfz-en.svg"/>
                    <img src="/brand/gfz-small.svg" alt="GFZ Helmholtz Centre for Geosciences"/>
                </picture>
            </a>
            <div class="header-brand">
                <a class="header-home" href="/">"GROVER"<span class="visually-hidden">" home"</span></a>
                <span class="header-subtitle">"IGSN Metadata Generator"</span>
                <span class="header-status">
                    <HeaderLabel text="Closed Alpha" icon=include_str!("icons/lock.svg")/>
                </span>
            </div>
            <div class="header-end">
                <nav class="header-actions" aria-label="GROVER support">
                    <button type="button" disabled>
                        <HeaderLabel text="Help" icon=include_str!("icons/question-circle.svg")/>
                    </button>
                    <a href="https://github.com/McNamara84/grover/issues/new" target="_blank" rel="noopener">
                        <HeaderLabel text="Feedback" icon=include_str!("icons/chat-left-text.svg")/>
                    </a>
                </nav>
                <a class="header-services" href="https://dataservices.gfz.de/" target="_blank" rel="noopener">
                    <img src="/brand/gfz-data-services.svg" alt="GFZ Data Services"/>
                </a>
            </div>
        </header>
    }
}

#[component]
fn HeaderLabel(text: &'static str, icon: &'static str) -> impl IntoView {
    view! {
        <span class="header-label">{text}</span>
        <span class="header-icon" aria-hidden="true" inner_html=icon/>
    }
}
