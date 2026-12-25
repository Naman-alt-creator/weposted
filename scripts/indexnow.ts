// Tells Bing and others about every public page. Run it after a release: npm run indexnow
process.env.WEPOSTED_URL ??= "https://weposted.app";
const { announce, PAGES } = await import("../src/core/site");
const status = await announce();
if (status === 200 || status === 202) console.log(`Told them about ${Object.keys(PAGES).length} pages.`);
else { console.error(status === null ? "Nothing sent: WEPOSTED_URL isn't weposted.app." : `They answered ${status}.`); process.exitCode = 1; }
