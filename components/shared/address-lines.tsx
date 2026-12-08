import { Fragment } from "react";

/** The hospital's address (one or two lines, from /admin/site), a line break between lines. */
export function AddressLines({ lines }: { lines: string[] }) {
  return lines.map((line, index) => (
    <Fragment key={index}>
      {index > 0 && <br />}
      {line}
    </Fragment>
  ));
}
