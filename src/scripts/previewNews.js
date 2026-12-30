// previewNews.js
// Client-side renderer for the news preview page (src/news/preview.html).
// Fetches a single news_posts row — by id, or by id + preview token for a
// draft — and renders it exactly like the live site would, in one of three
// views: full | card | hero.
//
// IMPORTANT — keep in sync (no bundler here, so logic is intentionally duplicated):
//   • renderMarkdown() / sanitize() must match the `markdown` + `sanitize`
//     filters in .eleventy.js.
//   • resolvePhoto() must match the image_path mapping in src/_data/news.js.
//   • The per-view HTML must match the class structure of src/news/[slug].html
//     (full), src/news/news.html (card), and src/index.html (hero).
(function () {
  "use strict";

  var root = document.getElementById("preview-root");
  if (!root) return;

  var SUPABASE_URL = window.__SUPABASE_URL;
  var SUPABASE_ANON_KEY = window.__SUPABASE_ANON_KEY;

  var params = new URLSearchParams(window.location.search);
  var id = params.get("id");
  var view = params.get("view") || "full";
  var token = params.get("token");

  var banner = document.getElementById("preview-banner");

  function showMessage(msg) {
    root.innerHTML =
      '<div class="content__container"><p style="padding:2rem;text-align:center;">' +
      msg +
      "</p></div>";
  }

  /**
   * Replaces the banner's neutral placeholder with the post's real publication
   * state. The build gates news on `public === true` (src/_data/news.js), so
   * that column alone decides whether the post is live on the site — the banner
   * must not claim "not yet public" for a post that is already published.
   *
   * @param {boolean} isPublic - The row's `public` column, coerced to a boolean.
   */
  function showStatus(isPublic) {
    if (!banner) return;
    banner.classList.add(isPublic ? "preview-banner--public" : "preview-banner--draft");
    banner.textContent = isPublic
      ? "Published — this preview renders the latest saved version, which may differ from the live page until the site rebuilds."
      : "Draft — not public yet. This preview renders the latest saved version.";
  }

  if (!id) {
    showMessage("No post id provided.");
    return;
  }

  // --- Markdown render (keep in sync with .eleventy.js `markdown` filter) ---
  function renderMarkdown(content) {
    var md = window.markdownit({ html: true, linkify: true });
    var html = md.render(content || "");
    // Unwrap <img> from <p> wrappers so adjacent images can sit inline.
    html = html.replace(/<p>\s*((?:<img[^>]*>\s*)+)<\/p>/gi, "$1");
    return html;
  }

  // --- Sanitize (keep in sync with .eleventy.js `sanitize` filter) ---
  function sanitize(html) {
    return window.DOMPurify.sanitize(html, {
      ADD_TAGS: ["iframe"],
      ADD_ATTR: ["allow", "allowfullscreen", "frameborder", "loading", "referrerpolicy", "target"],
      USE_PROFILES: { html: true },
    });
  }

  // --- image_path -> public URL (keep in sync with src/_data/news.js) ---
  function resolvePhoto(imagePath) {
    if (!imagePath) return null;
    var baseUrl = SUPABASE_URL + "/storage/v1/object/public/news/";
    return /^https?:\/\//.test(imagePath.trim())
      ? imagePath.trim()
      : baseUrl + encodeURIComponent(imagePath);
  }

  // Matches the Luxon DATE_MED format used by the `postDate` filter.
  function formatDate(iso) {
    if (!iso) return "";
    try {
      return new Intl.DateTimeFormat(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      }).format(new Date(iso));
    } catch (e) {
      return iso;
    }
  }

  function escapeHtml(s) {
    return (s == null ? "" : String(s))
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function tagsArray(post) {
    return (post.news_post_tags || []).map(function (r) { return r.tags; }).filter(Boolean);
  }

  // --- View renderers (mirror the live templates) ---

  // --- Full article (mirrors src/news/[slug].html) ---
  // The preview can't know the post's number or its neighbours, so the
  // number reads "Preview" and the Newer/Older pager is left out.
  function renderFull(post) {
    var photo = resolvePhoto(post.image_path);
    var body = sanitize(renderMarkdown(post.content));
    var words = ((post.content || "").match(/\w+/g) || []).length;
    var minutes = Math.ceil(words / 230);
    var date = (post.publish_date || "").slice(0, 10);
    return (
      '<article class="news-article">' +
        (photo ? '<img class="news-article__photo" src="' + escapeHtml(photo) + '" alt="">' : "") +
        '<header class="section news-article__band" data-ground="ink">' +
          '<p class="meta">Preview · <time datetime="' + escapeHtml(post.publish_date) + '">' +
            escapeHtml(date) + "</time> · " + (minutes || 1) + " min</p>" +
          '<h1 class="news-article__title">' + escapeHtml(post.title) + "</h1>" +
        "</header>" +
        '<div class="pipe news-article__main"></div>' +
        '<div class="section news-article__body">' +
          '<div class="pipe pipe--vertical news-article__downcomer"><span class="pipe__collar"></span></div>' +
          '<div class="news-article__column">' +
            '<div class="content">' + body + "</div>" +
            '<p class="news-article__end meta">End of preview. ' + words + " words.</p>" +
          "</div>" +
          '<div class="pipe news-article__return"><span class="pipe__collar"></span><span class="pipe__valve"></span></div>' +
        "</div>" +
      "</article>"
    );
  }

  // --- List card (mirrors a card in src/news/news.html) ---
  // The grid's columns are scoped to .page--news, so the card view borrows
  // that page class, and the card sits in the grid as it would in the list.
  function renderCard(post) {
    var photo = resolvePhoto(post.image_path);
    var date = (post.publish_date || "").slice(0, 10);
    document.getElementById("swup").className = "page page--news";
    return (
      '<section class="section news-list">' +
        '<ol class="news-list__grid" role="list"><li>' +
          '<a class="card" href="#">' +
            '<div class="card__frame">' +
              (photo
                ? '<img class="card__photo" src="' + escapeHtml(photo) + '" alt="">'
                : '<div class="card__photo"></div>') +
              '<span class="card__number" aria-hidden="true">000</span>' +
            "</div>" +
            '<div class="card__panel">' +
              '<p class="meta">Preview · Filed <time datetime="' + escapeHtml(post.publish_date) + '">' +
                escapeHtml(date) + "</time></p>" +
              '<h2 class="card__title">' + escapeHtml(post.title) + "</h2>" +
            "</div>" +
          "</a>" +
        "</li></ol>" +
      "</section>"
    );
  }

  // --- Hero (no counterpart in the new design yet) ---
  // The new site has no news hero, and the news lists leave hero posts out,
  // so this view says so instead of showing a look the site doesn't have.
  function renderHero() {
    return (
      '<section class="section">' +
        '<p class="meta">The new site has no hero view for news yet. Use Full article or List card.</p>' +
      "</section>"
    );
  }

  var RENDERERS = { full: renderFull, card: renderCard, hero: renderHero };

  // --- Fetch the post, then render the requested view ---
  //
  // Two paths, because #232 closed anon's read of unpublished rows: the anon
  // key only ever sees `public = true` posts, so a draft fetched straight from
  // the table comes back empty and reads as "deleted".
  //
  //   • Token in the URL (the CMS always puts one there) goes to the
  //     news_post_preview RPC, which is SECURITY DEFINER and returns the post
  //     for a matching id + token whether or not it is public. It builds
  //     `news_post_tags` into the same shape the table read asks for, so the
  //     renderers need no second request — and must not make one, because
  //     news_post_tags' policy delegates to news_posts, putting a draft's tags
  //     as far out of anon's reach as the draft itself.
  //   • No token keeps the old table read, so a link without one still
  //     previews a published post exactly as it did before.

  function readJson(res) {
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }

  function fetchByToken() {
    return fetch(SUPABASE_URL + "/rest/v1/rpc/news_post_preview", {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: "Bearer " + SUPABASE_ANON_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_id: id, p_token: token }),
      // Returns jsonb, so the body is the post object itself — not a one-row
      // array — and a bare `null` when the pair does not match.
    }).then(readJson);
  }

  function fetchPublic() {
    return fetch(
      SUPABASE_URL +
        "/rest/v1/news_posts?id=eq." + encodeURIComponent(id) +
        "&select=*,news_post_tags(tag_id,tags(id,name))",
      { headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + SUPABASE_ANON_KEY } }
    )
      .then(readJson)
      .then(function (rows) { return rows && rows.length ? rows[0] : null; });
  }

  (token ? fetchByToken() : fetchPublic())
    .then(function (post) {
      if (!post) {
        showMessage(
          token
            ? "Preview not found — the preview link may be wrong, or the post may have been deleted."
            : "Preview not found — the post may have been deleted."
        );
        return;
      }
      showStatus(post.public === true);
      var renderer = RENDERERS[view] || renderFull;
      root.innerHTML = renderer(post);
    })
    .catch(function (err) {
      showMessage("Could not load preview: " + (err && err.message ? err.message : "network error"));
    });
})();
