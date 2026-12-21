/** An error that the user can fix, such as an export with no source maps. */
export class DeadwoodError extends Error {
  override name = 'DeadwoodError'
}
