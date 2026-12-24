// WePosted's own launch post, and the version of it for each platform. The landing page shows the same words.
export const POST = {
  title: "WePosted is open source",
  body: `WePosted is open source.

You write one post. WePosted makes a version for LinkedIn, X, Instagram, Threads and Substack, and you approve each one before it goes out.

There are two things it can't do. Substack doesn't let apps publish, so you paste that one in yourself. And some platforms don't share every number, so we show "Not shared" where another tool might show a zero.

You can run it on your own server. The code is at https://github.com/Naman-alt-creator/weposted`,
};
export const VERSIONS = {
  linkedin: { text: `We made WePosted open source, so you can read the code before you trust it with your accounts.

You write one post. It makes a version for LinkedIn, X, Instagram, Threads and Substack, and you approve each one before it goes out.

What it can't do:
– Publish to Substack. Substack doesn't let apps do that, so you paste it in yourself.
– Show numbers a platform keeps to itself. You'll see "Not shared", not a zero.

You can also run it on your own server: https://github.com/Naman-alt-creator/weposted

What would you check first?` },
  x: { text: "", parts: [
    `WePosted is open source.

Write one post, get a version for each platform, and approve them before they go out.`,
    `Two things it can't do.

Substack doesn't let apps publish, so you paste that one in.

Some platforms don't share every number. We write "Not shared" there, not a zero.`,
    `You can read the code or run it on your own server:

https://github.com/Naman-alt-creator/weposted`,
  ] },
  instagram: { text: `This is one post, rewritten for five platforms, before any of it goes out.

WePosted is open source now. You write once, check each version, and approve the ones you like.

Links don't work in captions, so search GitHub for WePosted.` },
  threads: { text: `Something we learned building a posting tool: Substack doesn't let any app publish for you.

So ours writes the newsletter and you paste it in. LinkedIn, X, Instagram and Threads it posts itself, once you've said yes.

It's open source now if you want to look inside: https://github.com/Naman-alt-creator/weposted` },
  substack: { title: "WePosted is open source", text: `WePosted is for the news you'd otherwise rewrite five times, once for every place you post it.

You write it once. WePosted makes a version for LinkedIn, X, Instagram, Threads and Substack. You read each one, change what you like, and approve it. Nothing goes out before that.

It has limits, and we'd rather you heard them from us. Substack doesn't let apps publish, so you are reading a post that was pasted in by hand. Some platforms don't share every number, and there we write "Not shared" instead of a zero.

The code is public under the AGPL. You can read it, change it, or run the whole thing on your own server: https://github.com/Naman-alt-creator/weposted` },
};
