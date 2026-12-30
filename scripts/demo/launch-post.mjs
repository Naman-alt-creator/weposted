// WePosted's own launch post, and the version of it for each platform. The landing page shows the same words.
export const POST = {
  title: "WePosted is open source",
  body: `WePosted is open source.

You write one post. WePosted makes a version for LinkedIn, X, Threads, Facebook and Reddit, and you approve each one before it goes out.

There are two things it won't do. It doesn't answer comments, so that part is still yours. And LinkedIn doesn't share a post's numbers with us, so we show "Not shared" where another tool might show a zero.

You can run it on your own server. The code is at https://github.com/Naman-alt-creator/weposted`,
};
export const VERSIONS = {
  linkedin: { text: `We made WePosted open source, so you can read the code before you trust it with your accounts.

You write one post. It makes a version for LinkedIn, X, Threads, Facebook and Reddit, and you approve each one before it goes out.

What it won't do:
– Answer comments. That part is still yours.
– Show numbers a platform keeps to itself. You'll see "Not shared", not a zero.

You can also run it on your own server: https://github.com/Naman-alt-creator/weposted

What would you check first?` },
  x: { text: "", parts: [
    `WePosted is open source.

Write one post, get a version for each platform, and approve them before they go out.`,
    `Two things it won't do.

It doesn't answer comments. That part is still yours.

Some platforms don't share every number. We write "Not shared" there, not a zero.`,
    `You can read the code or run it on your own server:

https://github.com/Naman-alt-creator/weposted`,
  ] },
  threads: { text: `Something we learned building a marketing tool: LinkedIn won't tell us how your post did.

So ours says "Not shared" there. X, Threads and Facebook do share their numbers, and you get those.

It's open source now if you want to look inside: https://github.com/Naman-alt-creator/weposted` },
  facebook: { text: `WePosted is open source now.

You write a post once. It drafts a version for each place you post, and nothing goes out until you've read it and said yes.

It won't answer comments for you. You can read the code or run it yourself: https://github.com/Naman-alt-creator/weposted` },
  reddit: { title: "I made my marketing tool open source. What would you check first?", text: `This is my own project, so read it with that in mind.

It takes one post and drafts a version for each network you use. You read every version before it goes out.

What's missing: it can't answer comments, and LinkedIn doesn't share a post's numbers with it.

It's AGPL, and you can run it on your own server: https://github.com/Naman-alt-creator/weposted

If you were deciding whether to trust it with your accounts, where in the code would you look first?` },
};
