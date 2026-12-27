import { Fragment } from 'react'

/** A user name that may break after an underscore, so a long one uses a second line instead of being cut off. */
export const Name = ({ of }: { of: string }) => (
  <>
    {of.split(/(?<=_)/).map((part, index) => (
      <Fragment key={index}>
        {index > 0 && <wbr />}
        {part}
      </Fragment>
    ))}
  </>
)
