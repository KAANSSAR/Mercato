// Re-mounts on every navigation, so each page rises into view as it opens.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
