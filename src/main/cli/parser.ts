export interface ParsedCliArgs {
  _: string[]
  '--new-window'?: boolean
  '--help'?: boolean
  '--version'?: boolean
}

const parseArgs = (argv: string[]): ParsedCliArgs => {
  const result: ParsedCliArgs = { _: [] }

  for (const arg of argv) {
    if (arg.startsWith('--')) {
      const [key, value] = arg.split('=')
      if (value === undefined) {
        (result as Record<string, unknown>)[key] = true
      } else {
        (result as Record<string, unknown>)[key] = value
      }
    } else {
      result._.push(arg)
    }
  }

  return result
}

export default parseArgs
