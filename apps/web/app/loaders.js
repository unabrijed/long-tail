function Pulse() {
  return (
    <span className="pulse" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

export function Loading({ children, emblem = false }) {
  return (
    <span className={emblem ? 'loading emblem' : 'loading'} role="status" data-nosnippet="">
      {emblem ? (
        <span className="halo" aria-hidden="true">
          <img src="/bonsai.svg" width="40" height="40" alt="" />
        </span>
      ) : (
        <Pulse />
      )}
      <span className="shimmer">{children}</span>
    </span>
  );
}

// Stack both labels so the button keeps its dimensions during a request.
export function ActionButton({ pending, children, disabled, ...props }) {
  return (
    <button {...props} disabled={!!pending || disabled} aria-busy={!!pending}>
      <span className="actionLabel">
        <span aria-hidden={!!pending}>{children}</span>
        {pending && <Loading>{pending}</Loading>}
      </span>
    </button>
  );
}

export function Skeleton({ width, height = 10 }) {
  return <span aria-hidden="true" className="skeleton" style={{ width, height }} />;
}
