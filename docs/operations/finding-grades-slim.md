# Grade review findings

Give every finding one grade, whichever review raised it. Judge its effect and reach,
and name the realistic trigger or cost that shows it.

- **P1**: the change must not ship with it. A requirement is missed, a realistic use
  gives a wrong result, loses or exposes data or opens an attack, or a binding ADR is
  broken.
- **P2**: fix it before merge. Its harm is real but limited, or later work would keep
  paying for it.
- **P3**: minor. Fix it if that is cheap.
- **nit**: a preference. No action is expected.
