use super::*;
use axum::body::{Body, to_bytes};
use axum::http::{Request, StatusCode, header};
use tower::ServiceExt;

fn app() -> Router {
    router(LeptosOptions::builder().output_name("grover").build())
}

async fn initial_html(path: &str, expected_status: StatusCode) -> String {
    let request = Request::get(path).body(Body::empty()).unwrap();
    let response = app().oneshot(request).await.unwrap();
    assert_eq!(response.status(), expected_status);
    assert_eq!(
        response.headers()[header::CONTENT_TYPE],
        "text/html; charset=utf-8"
    );

    let body = to_bytes(response.into_body(), 64 * 1024).await.unwrap();
    String::from_utf8(body.to_vec()).unwrap()
}

#[tokio::test]
async fn home_serves_the_step_1_placeholders_in_the_initial_html() {
    let html = initial_html("/", StatusCode::OK).await;
    assert!(html.contains("<title>GROVER</title>"));
    assert!(!html.contains("This is where GROVER is being developed"));
    let (_, after_header) = html.split_once("<main>").unwrap();
    let (main, _) = after_header.split_once("</main>").unwrap();
    assert!(main.contains(r#"aria-label="Metadata assistant""#));
    assert!(main.contains(r#"aria-label="Context""#));
    let mut rest = main;
    for name in [
        "Metadata Assistant",
        "Draft bar",
        "Intro",
        "Info banner",
        "Overview card 1",
        "Overview card 2",
        "Overview card 3",
        "Start a new metadata session",
        "Resources",
        "Before you start",
        "Draft in this browser",
    ] {
        let (_, after) = rest
            .split_once(&format!(">{name}<"))
            .unwrap_or_else(|| panic!("{name} is missing or out of order"));
        rest = after;
    }
    assert_eq!(main.matches(r#"class="placeholder"#).count(), 11);
}

#[tokio::test]
async fn changelog_serves_the_current_release_in_the_initial_html() {
    let html = initial_html("/changelog", StatusCode::OK).await;
    let (_, after_header) = html.split_once("<main>").unwrap();
    let (main, _) = after_header.split_once("</main>").unwrap();
    let (navigation, _) = main
        .split_once("<h1>Release notes for GROVER</h1>")
        .unwrap();
    assert!(navigation.contains(r#"href="/""#));
    assert!(navigation.contains("Back to GROVER"));
    assert!(main.contains("v0.1.0dev"));
    assert!(main.contains("Unreleased"));
    assert!(main.contains("Added"));
    assert!(main.contains("Open the release notes from the version button in the footer"));
    assert!(main.contains("open a feedback issue on GitHub"));
}

#[tokio::test]
async fn every_page_serves_the_same_header_before_main() {
    let mut headers = Vec::new();
    for (path, status) in [
        ("/", StatusCode::OK),
        ("/changelog", StatusCode::OK),
        ("/missing-page", StatusCode::NOT_FOUND),
    ] {
        let html = initial_html(path, status).await;
        assert_eq!(html.matches("<header").count(), 1);
        let (before_main, _) = html.split_once("<main>").unwrap();
        let (_, header) = before_main.split_once("<header").unwrap();
        headers.push(header.split_once("</header>").unwrap().0.to_owned());
    }
    let header = &headers[0];
    assert!(headers.iter().all(|other| other == header));
    for href in [
        "https://www.gfz.de/en/",
        "/",
        "https://github.com/McNamara84/grover/issues/new",
        "https://dataservices.gfz.de/",
    ] {
        assert!(header.contains(&format!(r#"href="{href}""#)));
    }
    assert_eq!(header.matches("href=").count(), 4);
    assert!(header.contains(r#"type="button" disabled"#));
    assert!(header.contains("Closed Alpha"));
}

#[tokio::test]
async fn the_static_file_handler_serves_the_header_artwork_and_font() {
    let options = LeptosOptions::builder()
        .output_name("grover")
        .site_root(concat!(env!("CARGO_MANIFEST_DIR"), "/public"))
        .build();
    let app = router(options);
    for (path, content_type) in [
        ("/brand/gfz-en.svg", "image/svg+xml"),
        ("/brand/gfz-small.svg", "image/svg+xml"),
        ("/brand/gfz-data-services.svg", "image/svg+xml"),
        ("/fonts/instrument-sans.ttf", "font/ttf"),
    ] {
        let response = app
            .clone()
            .oneshot(Request::get(path).body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK, "{path}");
        assert_eq!(response.headers()[header::CONTENT_TYPE], content_type);
        let body = to_bytes(response.into_body(), 1024 * 1024).await.unwrap();
        assert!(!body.is_empty(), "{path}");
    }
}

#[tokio::test]
async fn the_home_changelog_and_not_found_pages_share_one_footer_after_main() {
    fn footer(html: &str) -> &str {
        assert_eq!(html.matches("<footer").count(), 1);
        let (_, after_main) = html.split_once("</main>").unwrap();
        let (_, content) = after_main.split_once("<footer").unwrap();
        content.split_once("</footer>").unwrap().0
    }
    let home = initial_html("/", StatusCode::OK).await;
    let changelog = initial_html("/changelog", StatusCode::OK).await;
    let missing = initial_html("/missing-page", StatusCode::NOT_FOUND).await;
    assert!(missing.contains(r#"<div class="page-notice"><p>Page not found."#));
    let home_footer = footer(&home);
    assert_eq!(home_footer, footer(&changelog));
    assert_eq!(home_footer, footer(&missing));
    assert!(home_footer.contains(r#"commandfor="changelog-dialog""#));
    assert!(home_footer.contains(r#"command="show-modal""#));
    let (_, after_dialog) = home.split_once("<dialog").unwrap();
    let (dialog, _) = after_dialog.split_once("</dialog>").unwrap();
    assert!(dialog.contains(r#"id="changelog-dialog""#));
    assert!(dialog.contains("Release notes for GROVER"));
    assert!(dialog.contains("v0.1.0dev"));
}

#[tokio::test]
async fn a_missing_browser_asset_returns_not_found() {
    let request = Request::get("/pkg/missing-asset.wasm")
        .body(Body::empty())
        .unwrap();
    let response = app().oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn the_home_page_rejects_post_requests() {
    let request = Request::post("/").body(Body::empty()).unwrap();
    let response = app().oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::METHOD_NOT_ALLOWED);
}
