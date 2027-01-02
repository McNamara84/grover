use crate::changelog::{CHANGELOG_DIALOG_ID, CURRENT_VERSION, ChangelogDialog};
use leptos::prelude::*;

#[component]
pub(super) fn Footer() -> impl IntoView {
    view! {
        <footer class="site-footer">
            <nav class="footer-info" aria-label="Site information">
                <a href="https://www.gfz.de/erklaerung-zur-barrierefreiheit" hreflang="de"
                    target="_blank" rel="noopener">
                    "Accessibility"
                </a>
                <a href="https://gfz-data-services.gfz.de/about-us/data-protection" target="_blank" rel="noopener">
                    "Data protection"
                </a>
                <a href="https://gfz-data-services.gfz.de/about-us/legal-notice" target="_blank" rel="noopener">
                    "Imprint"
                </a>
                <button type="button" commandfor=CHANGELOG_DIALOG_ID command="show-modal" aria-haspopup="dialog">
                    {CURRENT_VERSION}<span class="visually-hidden">" changelog"</span>
                </button>
            </nav>
            <nav class="footer-social" aria-label="GFZ social media">
                <a href="https://www.instagram.com/gfz_potsdam/" aria-label="GFZ on Instagram"
                    target="_blank" rel="noopener" inner_html=include_str!("icons/instagram.svg")/>
                <a href="https://www.youtube.com/user/GFZvideos" aria-label="GFZ on YouTube"
                    target="_blank" rel="noopener" inner_html=include_str!("icons/youtube.svg")/>
                <a href="https://bsky.app/profile/gfz.bsky.social" aria-label="GFZ on Bluesky"
                    target="_blank" rel="noopener" inner_html=include_str!("icons/bluesky.svg")/>
                <a href="https://de.linkedin.com/company/gfz-helmholtz-zentrum-fuer-geoforschung"
                    aria-label="GFZ on LinkedIn" target="_blank" rel="noopener"
                    inner_html=include_str!("icons/linkedin.svg")/>
            </nav>
        </footer>
        <ChangelogDialog/>
    }
}
