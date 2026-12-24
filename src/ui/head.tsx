/** The bar at the top of every screen: what this is on the left, what you can do on the right. */
export function Head({ title, meta, children }: { title: React.ReactNode; meta?: React.ReactNode; children?: React.ReactNode }) {
  return <header className="page-head"><div className="t"><h1 className="clip">{title}</h1>{meta && <span className="meta">{meta}</span>}</div>{children && <div className="actions">{children}</div>}</header>;
}
