# Grade review findings

Give every finding one grade, whichever review raised it. Judge its effect, and
name the realistic trigger or cost that shows it.

- **P1**: the change must not ship with it. However few people it reaches, a requirement
  is missed, a realistic use gives a wrong result, loses or exposes data or opens an
  attack, a binding ADR is broken, or a check, review or authorisation is skipped.
- **P2**: fix it before merge. The change does what it should, but a likely failure or
  later change would expose a weakness, or later work would keep paying for it.
- **P3**: minor. Fix it if that is cheap.
- **nit**: a preference. No action is expected.
