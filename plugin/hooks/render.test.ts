import { expect, test } from 'claude-code/testing'

import { checkNames, convertArgv, fromWhich, once, sessionDir } from './render'

// The functions that take `$` (findConverter, toPng, workDir) are thin shells around these; a test file
// cannot hand them a hook's `$`, so they are exercised through the mod's own hooks (register.test.tsx).

const SIPS = { name: 'sips', path: '/usr/bin/sips' } as const

test('the converter is looked for once, a miss included', async () => {
  const cache = new Map<string, Promise<string | null>>()
  let asked = 0
  const make = async () => (asked++, null)
  expect(await Promise.all([once(cache, 's1', make), once(cache, 's1', make), once(cache, 's1', make)])).toEqual([null, null, null])
  expect(asked).toBe(1)
  await once(cache, 's2', make)
  expect(asked).toBe(2)
})

test('rsvg-convert is the first line of which, none when it is not found', () => {
  expect(fromWhich({ exitCode: 0, stdout: '/opt/bin/rsvg-convert\n/usr/bin/rsvg-convert\n' })).toEqual({ name: 'rsvg-convert', path: '/opt/bin/rsvg-convert' })
  expect(fromWhich({ exitCode: 1, stdout: '' })).toBeNull()
  expect(fromWhich({ exitCode: 0, stdout: '\n' })).toBeNull()
  expect(fromWhich(undefined)).toBeNull()
})

test('twelve drawings make one process whose names ride as plain arguments', () => {
  const names = Array.from({ length: 12 }, (_, i) => `links-${i}`)
  const argv = convertArgv(SIPS, '/tmp/swarm-x', names)
  expect(argv.slice(0, 2)).toEqual(['/bin/sh', '-c'])
  // After the script: the folder ($0), the converter's name and path, then the names.
  expect(argv.slice(3)).toEqual(['/tmp/swarm-x', 'sips', '/usr/bin/sips', ...names])
  // The script is a constant: no name, folder or path is spliced into it.
  expect(argv[2]).not.toContain('links-')
  expect(argv[2]).not.toContain('/tmp/swarm-x')
})

test('a name that is not [a-z0-9-]+ is refused', () => {
  for (const bad of ['a b', 'x;rm', '../x', 'A', '$(x)', '', 'a\nb', "x'y"]) {
    expect(() => convertArgv(SIPS, '/tmp/d', ['top', bad])).toThrow('bad picture name')
    expect(() => checkNames([bad])).toThrow('bad picture name')
  }
  expect(() => checkNames(['top', 'bottom', 'links-0'])).not.toThrow()
})

test('the session folder is one segment under the temporary folder', () => {
  expect(sessionDir({ tmp: '/var/folders/t/' }, 'abc-1')).toBe('/var/folders/t/swarm-abc-1')
  expect(sessionDir({ tmp: '/var/folders/t' }, '../../etc/x y')).toBe('/var/folders/t/swarm-______etc_x_y')
  expect(sessionDir({ tmp: '/var/folders/t' }, '/abs')).toBe('/var/folders/t/swarm-_abs')
  // a temporary folder shared by every user is passed over for a per-user one
  expect(sessionDir({ tmp: '/tmp', runtime: '/run/user/1000', home: '/home/me' }, 'abc')).toBe('/run/user/1000/swarm-abc')
  expect(sessionDir({ tmp: '/var/tmp/', home: '/home/me' }, 'abc')).toBe('/home/me/.cache/swarm-abc')
  expect(sessionDir({ home: '/home/me' }, 'abc')).toBe('/home/me/.cache/swarm-abc')
  expect(sessionDir({}, 'abc')).toBe('/tmp/swarm-abc')
})
