//! Produce library grids, filters and focus targets from a host-independent view model.
use serde::Deserialize;
use std::fmt::Write;
use wasm_bindgen::prelude::*;

#[derive(Default, Deserialize)]
#[serde(default)]
struct Game {
    id: String,
    title: String,
    system: String,
    source: String,
    filename: String,
    genre: Option<String>,
    franchise: Option<String>,
    playtime: u64,
    developer: Option<String>,
    publisher: Option<String>,
    year: Option<u16>,
    cover: bool,
    unavailable: Option<String>,
    region: Option<String>,
    tags: Vec<String>,
    favorite: bool,
    added: u64,
    played: u64,
    #[serde(rename = "playCount")]
    count: u32,
}
#[derive(Default, Deserialize)]
#[serde(default)]
struct Query {
    search: String,
    system: String,
    genre: String,
    franchise: String,
    decade: String,
    region: String,
    tags: String,
    sort: String,
    letters: String,
    view: String,
}
fn escaped(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}
fn normalized(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}
fn tile(html: &mut String, g: &Game) {
    let title = escaped(&g.title);
    let id = escaped(&g.id);
    let demo = g.source == "demo";
    let mut meta = escaped(if g.system.is_empty() {
        "NES"
    } else {
        &g.system
    });
    if let Some(genre) = &g.genre {
        let _ = write!(meta, " · {}", escaped(genre));
    }
    if let Some(region) = g
        .region
        .as_deref()
        .filter(|r| *r != "Unknown" && !r.contains(','))
        .or(demo.then_some("Homebrew"))
    {
        meta.push_str(" · ");
        meta.push_str(&escaped(region));
    }
    if let Some(year) = g.year {
        let _ = write!(meta, " · {year}");
    }
    let heart = if g.favorite {
        "Remove from favorites"
    } else {
        "Add to favorites"
    };
    let on = g.favorite;
    let launch = if g.unavailable.is_some() {
        String::new()
    } else {
        format!(
            r##"<button data-play="{id}" aria-label="Play {title}" class="launch icon"><svg aria-hidden="true"><use href="#play"/></svg></button>"##
        )
    };
    let _ = write!(html, r#"<article><button class="tile" data-info="{id}">"#);
    if g.cover {
        let _ = write!(
            html,
            r#"<img class="cover box" src="./_local/cover/{id}" alt="" loading="lazy" decoding="async" data-art="{id}">"#
        );
    } else if demo && g.filename == "Orbit.nes" {
        html.push_str(r#"<div class="cover demo"><img src="./art/orbit-word.png" alt=""></div>"#)
    } else {
        let _ = write!(
            html,
            r#"<canvas class="cover" data-cover="{id}" width="480" height="320" aria-hidden="true"></canvas>"#
        );
    }
    let _ = write!(
        html,
        r##"<strong>{title}</strong><small>{meta}</small></button><button class="icon fav" data-fav="{id}" title="{heart}" aria-label="{heart}" aria-pressed="{on}"><svg aria-hidden="true"><use href="#heart"/></svg></button>{launch}</article>"##
    );
}
#[wasm_bindgen]
pub fn library_view(data: &str, query: &str) -> Result<String, String> {
    let mut games: Vec<Game> = serde_json::from_str(data).map_err(|e| e.to_string())?;
    let q: Query = serde_json::from_str(query).map_err(|e| e.to_string())?;
    let mut enabled = [false; 128];
    let tokens: Vec<_> = q.search.split_whitespace().map(normalized).collect();
    let decade = q.decade.parse::<u16>().ok();
    games.retain(|g| {
        if (q.view == "favorites" && !g.favorite)
            || (q.view == "recent" && g.played == 0)
            || (!q.system.is_empty() && g.system != q.system)
            || (!q.franchise.is_empty() && g.franchise.as_ref() != Some(&q.franchise))
            || decade.is_some_and(|d| g.year.map(|year| year / 10) != Some(d / 10))
            || (!q.genre.is_empty() && g.genre.as_ref() != Some(&q.genre))
            || (!q.region.is_empty() && g.region.as_ref() != Some(&q.region))
            || (!q.tags.is_empty() && !g.tags.contains(&q.tags))
        {
            return false;
        }
        if !tokens.is_empty() {
            let plain = normalized(&format!(
                "{} {} {} {} {} {} {} {}",
                g.franchise.as_deref().unwrap_or(""),
                g.system,
                g.title,
                g.filename,
                g.genre.as_deref().unwrap_or(""),
                g.developer.as_deref().unwrap_or(""),
                g.publisher.as_deref().unwrap_or(""),
                g.year.map(|n| n.to_string()).unwrap_or_default()
            ));
            if !tokens.iter().all(|t| plain.contains(t)) {
                return false;
            }
        }
        let letter = g
            .title
            .chars()
            .next()
            .filter(char::is_ascii_alphabetic)
            .unwrap_or('#')
            .to_ascii_uppercase();
        enabled[letter as usize] = true;
        q.letters.is_empty() || q.letters.starts_with(letter)
    });
    if q.view != "shelf" {
        games.sort_by_cached_key(|g| g.title.to_lowercase());
        match q.sort.as_str() {
            "recent" => games.sort_by_key(|g| std::cmp::Reverse(g.played)),
            "added" => games.sort_by_key(|g| std::cmp::Reverse(g.added)),
            "playtime" => games.sort_by_key(|g| std::cmp::Reverse(g.playtime)),
            "count" => games.sort_by_key(|g| std::cmp::Reverse(g.count)),
            "reverse" => games.reverse(),
            "oldest" => games.sort_by_key(|g| g.year.unwrap_or(u16::MAX)),
            "newest" => games.sort_by_key(|g| std::cmp::Reverse(g.year)),
            _ => {}
        }
    }
    let mut html = String::new();
    for g in &games {
        tile(&mut html, g);
    }
    let active: String = "#ABCDEFGHIJKLMNOPQRSTUVWXYZ"
        .chars()
        .filter(|&c| enabled[c as usize])
        .collect();
    serde_json::to_string(&(games.len(), active, html)).map_err(|e| e.to_string())
}
#[test]
fn filter_escape_and_sort() {
    let model =
        r#"[{"title":"One <&","genre":"RPG","favorite":true},{"title":"Other"},{"title":"Two"}]"#;
    let result = library_view(
        model,
        r#"{"view":"favorites","search":"one","genre":"RPG"}"#,
    )
    .unwrap();
    let (n, letters, html): (usize, String, String) = serde_json::from_str(&result).unwrap();
    assert_eq!((n, letters.as_str()), (1, "O"));
    assert!(html.contains("One &lt;&amp;"));
    let result = library_view(model, r#"{"sort":"reverse","letters":"O"}"#).unwrap();
    assert!(result.find("Other").unwrap() < result.find("One").unwrap());
}

#[test]
fn cover_and_release_search() {
    let data = r#"[{"id":"a","title":"Sample","year":1991,"developer":"Quartz","publisher":"Mint","cover":true},{"id":"b","title":"Orbit"}]"#;
    let result = library_view(data, r#"{"search":"quartz mint 1991"}"#).unwrap();
    let (count, _, html): (usize, String, String) = serde_json::from_str(&result).unwrap();
    assert_eq!(count, 1);
    assert!(html.contains("./_local/cover/a"));
    assert!(!html.contains("Orbit"));
}

#[test]
fn combined_discovery_filters() {
    let model = r#"[{"title":"Another","year":1989,"franchise":"Quartz","playtime":12},{"title":"Earlier","year":1980,"franchise":"Quartz","playtime":900},{"title":"Future","year":1990,"franchise":"Quartz"},{"title":"Undated","franchise":"Quartz"},{"title":"Different","year":1985}]"#;
    let result = library_view(
        model,
        r#"{"decade":"1980","franchise":"Quartz","sort":"playtime"}"#,
    )
    .unwrap();
    let (count, letters, html): (usize, String, String) = serde_json::from_str(&result).unwrap();
    assert_eq!(count, 2);
    assert_eq!(letters, "AE");
    assert!(html.find("Earlier").unwrap() < html.find("Another").unwrap());
}
