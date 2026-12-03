# b-wrap26-core

The platform-free logic of b-wrap26, the year-in-review service (b-oss#1087; design in
[docs/b-wrap26/](../../docs/b-wrap26/)). Depends on `@b-oss/b-api` only; no Node, browser or Cloudflare
APIs. The stats rules are ported from the Python prototype the project started from.

- `listYear`, `readEntries`, `readPeople`: read one member's year with their own token. `readEntries`
  returns what it managed to read together with why it stopped, so a caller can store it, wait out a
  rate limit and carry on without reading anything twice. **Reading an entry with its comments clears
  that member's unread comment notifications for the entry**: ask them first.
- `buildStats`: the year's figures.
- `buildCards`: which cards to draw, in order, with what each shows and links to.
