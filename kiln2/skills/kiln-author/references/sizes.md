# Size changes

Expose dimensions through a destructured object with defaults. Pass the changes as one comma-separated argument, for example `build bench.js --sizes width=1.6,high=0.5`. Use the same names when calling that part from another module.

Build the normal size and a value near each relevant limit. For a wider seat, check the overhang and both legs. For a wider door, check the swept corner. For repeated sections, test a change that alters the count and check the end gaps.

Use `another` for an independent copy and `mirrored` to reflect across the YZ plane. A copy includes its existing placement. Apply additional translations with that placement in mind. Offer only the references the parent needs.

Use `random(seed)` once per independent source of variation. Call the returned function without arguments for a fraction or with two numbers for a range. A seed based on a stable part name keeps its variations independent of unrelated edits.
