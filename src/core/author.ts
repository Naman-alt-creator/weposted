/** Who the blog's posts are by. Until a person is filled in, posts are by WePosted itself and have no note about the author. */
export type Author = { name: string; role: string; bio: string; /** A picture in public/ */ photo: string; links: { label: string; href: string }[] };
export const AUTHOR: Author | null = null as Author | null;
