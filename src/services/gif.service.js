import ApiError from "../utils/ApiError.js";

// GIF search goes through the backend so the GIPHY key never reaches the browser.
// Get a free key at https://developers.giphy.com and set GIPHY_API_KEY.

const GIPHY = "https://api.giphy.com/v1";

// Only GIPHY media hosts are accepted when a client sends us a GIF to store
export const isGiphyUrl = (value) =>
  typeof value === "string" && value.length < 500 && /^https:\/\/(media\d*|i)\.giphy\.com\//i.test(value);

const pick = (images, keys) => {
  for (const key of keys) {
    if (images?.[key]?.url) return images[key];
  }
  return null;
};

export const searchGifs = async ({ q = "", type = "gifs", limit = 24, offset = 0 }) => {
  const apiKey = process.env.GIPHY_API_KEY;

  if (!apiKey) {
    throw new ApiError(503, "GIF search is not configured. Add GIPHY_API_KEY on the server.");
  }

  const kind = type === "stickers" ? "stickers" : "gifs";
  const query = String(q).trim().slice(0, 50);

  const params = new URLSearchParams({
    api_key: apiKey,
    limit: String(Math.min(40, Math.max(1, Number(limit) || 24))),
    offset: String(Math.max(0, Number(offset) || 0)),
    rating: "pg-13",
  });
  if (query) params.set("q", query);

  const url = `${GIPHY}/${kind}/${query ? "search" : "trending"}?${params}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  let response;
  try {
    response = await fetch(url, { signal: controller.signal });
  } catch {
    throw new ApiError(502, "GIF service is not reachable right now");
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) throw new ApiError(502, "GIF service returned an error");

  const json = await response.json();

  const items = (json.data ?? [])
    .map((item) => {
      const full = pick(item.images, ["fixed_height", "downsized", "original"]);
      const preview = pick(item.images, ["fixed_width_small", "fixed_height_small", "preview_gif", "fixed_height"]);
      if (!full || !isGiphyUrl(full.url) || !preview || !isGiphyUrl(preview.url)) return null;

      return {
        id: item.id,
        title: String(item.title ?? "").slice(0, 100),
        url: full.url,
        previewUrl: preview.url,
        width: Number(full.width) || null,
        height: Number(full.height) || null,
      };
    })
    .filter(Boolean);

  return { items, hasMore: items.length >= 1 && (json.pagination?.total_count ?? 0) > offset + items.length };
};