# [JSON Comparator](https://jihogrammer.github.io/json-comparator/?mode=edit&asis=ewogICJ2ZXJzaW9uIjogIjIwMjQtMDUtMDQiLAogICJhdXRob3IiOiAiamlob2dyYW1tZXIiLAogICJmZWF0dXJlcyI6IFsKICAgIHsKICAgICAgInN1bW1hcnkiOiAiQ29tcGFyZSBKU09OIgogICAgfSwKICAgIHsKICAgICAgInN1bW1hcnkiOiAiSG90a2V5IC0gY29tcGFyZSwgaW5kZW50YXRpb24sIHNldHRpbmdzIgogICAgfQogIF0KfQ%3D%3D&tobe=ewogICJ2ZXJzaW9uIjogIjIwMjQtMDUtMDYiLAogICJhdXRob3IiOiAiamlob2dyYW1tZXIiLAogICJmZWF0dXJlcyI6IFsKICAgIHsKICAgICAgInN1bW1hcnkiOiAiQ29tcGFyZSBKU09OIgogICAgfSwKICAgIHsKICAgICAgInN1bW1hcnkiOiAiSG90a2V5IC0gY29tcGFyZSwgaW5kZW50YXRpb24sIHNldHRpbmdzIgogICAgfSwKICAgIHsKICAgICAgInN1bW1hcnkiOiAiUHJpbnQgYSBjb21tYSBpZiB0aGUgbmV4dCBlbGVtZW50IGlzIHByZXNlbnQuIgogICAgfQogIF0KfQ%3D%3D)

> press the [`JSON Comparator`](https://jihogrammer.github.io/json-comparator/?mode=view&asis=ewogICJ2ZXJzaW9uIjogIjIwMjQtMDUtMDQiLAogICJhdXRob3IiOiAiamlob2dyYW1tZXIiLAogICJmZWF0dXJlcyI6IFsKICAgIHsKICAgICAgInN1bW1hcnkiOiAiQ29tcGFyZSBKU09OIgogICAgfSwKICAgIHsKICAgICAgInN1bW1hcnkiOiAiSG90a2V5IC0gY29tcGFyZSwgaW5kZW50YXRpb24sIHNldHRpbmdzIgogICAgfQogIF0KfQ%3D%3D&tobe=ewogICJ2ZXJzaW9uIjogIjIwMjQtMDUtMDYiLAogICJhdXRob3IiOiAiamlob2dyYW1tZXIiLAogICJmZWF0dXJlcyI6IFsKICAgIHsKICAgICAgInN1bW1hcnkiOiAiQ29tcGFyZSBKU09OIgogICAgfSwKICAgIHsKICAgICAgInN1bW1hcnkiOiAiSG90a2V5IC0gY29tcGFyZSwgaW5kZW50YXRpb24sIHNldHRpbmdzIgogICAgfSwKICAgIHsKICAgICAgInN1bW1hcnkiOiAiUHJpbnQgYSBjb21tYSBpZiB0aGUgbmV4dCBlbGVtZW50IGlzIHByZXNlbnQuIgogICAgfQogIF0KfQ%3D%3D) and `CMD + Enter`!

|Feature|Hotkey|
|:-:|:-:|
|HELP|`CMD + H`|
|INDENTATION|`CMD + I`|
|DARK THEME|`CMD + D`|
|LIGHT THEME|`CMD + L`|
|SETTINGS|`CMD + ,`|
|Compare & Edit|`CMD + Enter`|

## Use cases

### Check what changed in an API response

Paste the response before a deploy on the left and the response after on
the right, then press `CMD + Enter`. Added, removed, and changed fields are
highlighted in place, so a renamed field or a value that quietly changed
type (for example `1` becoming `"1"`) is easy to spot. Key order does not
matter: two objects that differ only in key order compare as identical.

```json
// as-is
{ "user": { "id": 42, "name": "kim" }, "total": 1 }
// to-be
{ "total": "1", "user": { "name": "kim", "id": 42, "email": "kim@example.com" } }
```

Here `user.id` and `user.name` are unchanged despite the reordering,
`user.email` shows as created, and `total` shows as deleted + created
because its type changed from number to string.

### Compare two versions of a config file

The same flow works for settings JSON: paste the old and new config and
read the highlighted lines instead of scanning both files. Nested objects
are compared recursively, and arrays are compared element by element, so
reordering an array counts as a change — unless the items carry an
identifier, as described next.

### Reordered lists with identifiers

When every item of an array is an object with a unique identifier field
(`id`, `_id`, `key`, or `name`, tried in that order), items are matched
by that field instead of by position. The opening bracket is annotated
with the field used, for example `[  // matched by "id"`, and an item
whose relative order changed is highlighted with a note such as
`{  // moved [0] → [2]` instead of showing up as deleted + created.
Inserting or removing an item in the middle likewise shows only that
item, and changes inside a matched item still diff normally. If the
identifier is missing, duplicated, or changes type between the two
sides, the array falls back to position-by-position comparison.

### Share a comparison as a link

The current comparison is encoded in the page URL (`mode`, `asis`, and
`tobe` parameters), so copying the address bar link shares the exact
comparison. `mode=view` opens it read-only; `mode=edit` opens it ready to
edit. Note that the link itself contains both JSON documents (base64), so
do not share links containing secrets or personal data.

### Strengths

- Runs entirely in the browser as a static page; there is no server-side
  storage of what you paste.
- Keyboard-first: compare, indentation, theme, and settings all have
  hotkeys (see the table above).
- Key order-insensitive object comparison with recursive highlighting of
  created, deleted, and exact values.

### Donation

If this tool saved you time, the donation button in the page header shows
Toss and Kakao QR codes.

### Development

Diff logic tests (nested structures, type changes, key order, arrays)
run with the Node.js built-in test runner, no dependencies:

```sh
node --test
```
