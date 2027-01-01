/** Product Hunt's own badge, with its number of votes. Our server asks for it, so a visitor's browser never has to call Product Hunt. The front page shows it from the launch on. */
const BADGE = "https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1395216&theme=dark";

export async function GET() {
  const svg = await fetch(BADGE, { signal: AbortSignal.timeout(5000), next: { revalidate: 600 } }).then((r) => (r.ok ? r.text() : "")).catch(() => "");
  if (!svg.includes("<svg")) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  return new Response(svg, { headers: {
    "content-type": "image/svg+xml", "x-content-type-options": "nosniff", "cache-control": "public, max-age=300, s-maxage=600, stale-while-revalidate=86400",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox", // a picture, even when someone opens it by itself
  } });
}
