/** Checks what Claude suggests against the resume and the job description. Anything that can't be backed up is dropped. */
import type { BulletMatch, MatchData, SkillMatch } from './types'
import { escapeTex, hasSkill, headingProblem, isListed, plainText, readBullets, readSkillGroups, readSkillLines, visibleBody } from './skills'

const NAME = /^[\p{L}\p{N}.][\p{L}\p{N} .+#&/()'’-]{0,39}$/u
const NUMBER_WORDS = /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|fifty|dozens?|hundreds?|thousands?|millions?|billions?|double[ds]?|tripled?)\b/gi

const words = (s: string) => s.match(/[\p{L}\p{N}][\p{L}\p{N}+#./'’-]*/gu)?.map((w) => w.replace(/[./'’-]+$/, '')) ?? []
const numbers = (s: string): string[] => [...(s.match(/\d+(?:[.,]\d+)*/g) ?? []), ...Array.from(s.match(NUMBER_WORDS) ?? [], (w) => w.toLowerCase())]
const parts = (w: string) => w.split(/[-/]/).filter(Boolean)
const commands = (s: string): string[] => s.match(/\\[a-zA-Z]+/g) ?? []
const loose = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim()
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const list = (v: unknown) => (Array.isArray(v) ? v.filter(isObject).slice(0, 60) : [])

/** True if the words, at least two of them, really appear in the text one after another. */
const isQuote = (quote: string, text: string) => quote.length < 250 && loose(quote).includes(' ') && ` ${loose(text)} `.includes(` ${loose(quote)} `)

function balanced(s: string): boolean {
  let depth = 0
  for (const m of s.matchAll(/\\.|[{}]/gs)) {
    if (m[0] === '{') depth++
    else if (m[0] === '}' && --depth < 0) return false
  }
  return depth === 0 && !/\\$/.test(s)
}

/** Returns the safe LaTeX for a reworded bullet, or null if it says something the resume doesn't. */
export function checkBullet(before: string, suggested: string, body: string, skills: string[]): string | null {
  let after = suggested.replace(/\s+/g, ' ').trim().replace(/(?<!\\)[%&#_]/g, (c) => `\\${c}`)
  if (!/\$/.test(before)) after = escapeTex(after)
  if (!after || !balanced(after) || /[~^]/.test(after.replace(/\\./g, '')) || /\\\\/.test(after)) return null
  const allowed = new Set(commands(before))
  if (commands(after).some((c) => !allowed.has(c))) return null
  const links = (s: string): string[] => s.match(/\\(?:href|url)\s*\{[^{}]*\}/g) ?? []
  if (links(after).some((l) => !links(before).includes(l))) return null

  const was = plainText(before)
  const now = plainText(after)
  if (loose(was) === loose(now) || now.length > was.length * 1.25 + 15) return null
  const known = new Set(numbers(was))
  if (numbers(now).some((n) => !known.has(n))) return null
  // Nothing concrete may be lost either: every figure and name stays.
  const kept = new Set([...numbers(now), ...words(now).flatMap(parts)].map((w) => w.toLowerCase()))
  if (numbers(was).some((n) => !kept.has(n))) return null
  if (words(was).slice(1).filter((w) => /\p{Lu}/u.test(w)).flatMap(parts).some((w) => !kept.has(w.toLowerCase()) && !hasSkill(now, w))) return null
  if (skills.some((s) => hasSkill(now, s) && !hasSkill(body, s))) return null
  // A new name in the middle of a sentence (a tool, a company) has to be in the resume already.
  const seen = new Set(words(body).flatMap((w) => [w, ...parts(w)]).map((w) => w.toLowerCase()))
  const names = words(now).slice(1).filter((w) => /\p{Lu}/u.test(w)).flatMap(parts)
  return names.every((w) => seen.has(w.toLowerCase()) || hasSkill(body, w)) ? after : null
}

export function checkReply(reply: unknown, jd: string, tex: string): MatchData {
  const source = visibleBody(tex)
  if (source === null || !isObject(reply)) throw new Error('Claude’s answer couldn’t be read. Try again.')
  const body = plainText(source)
  const labels = readSkillLines(tex).map((l) => l.label)

  const groups = readSkillGroups(tex)
  const fresh = new Map<string, number>()
  const skills: SkillMatch[] = []
  // Named skills come first, so a described one can only add to them.
  for (const [s, described] of [...list(reply.skills).map((x) => [x, false] as const), ...list(reply.described).map((x) => [x, true] as const)]) {
    const name = String(s.name ?? '').replace(/\s+/g, ' ').trim()
    if (!NAME.test(name) || /\b(?:years?|yrs?)\b/i.test(name) || name.split(' ').length > 5) continue
    const asked = String(s.jobQuote ?? '').replace(/\s+/g, ' ').trim()
    // The job has to name the skill, or contain the very words said to describe it.
    if (described ? !isQuote(asked, jd) || isListed(tex, name) : !hasSkill(jd, name)) continue
    if (skills.some((x) => hasSkill(x.name, name) && hasSkill(name, x.name))) continue
    const quote = String(s.evidence ?? '').replace(/\s+/g, ' ').trim()
    const real = described ? isQuote(quote, body) : quote.length > 2 && quote.length < 200 && loose(body).includes(loose(quote))
    const shown = hasSkill(body, name)
    let heading = String(s.newHeading ?? '').replace(/\s+/g, ' ').trim()
    if (!heading || !groups || !NAME.test(heading) || headingProblem(groups, heading)) heading = ''
    else {
      heading = [...fresh.keys()].find((h) => h.toLowerCase() === heading.toLowerCase()) ?? heading
      fresh.set(heading, (fresh.get(heading) ?? 0) + 1)
    }
    skills.push({
      name,
      must: !described && s.must === true,
      group: described ? (real || shown ? 'described' : 'unknown') : isListed(tex, name) ? 'have' : shown ? (labels.length ? 'supported' : 'have') : 'unknown',
      ...(described && { jobQuote: asked }),
      evidence: real ? quote : '',
      line: labels.find((l) => l === s.line) ?? labels.at(-1) ?? '',
      heading
    })
  }
  // A new line costs space, so suggest at most two headings, each shared by two or more skills.
  const worth = [...fresh].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([h]) => h)
  for (const s of skills) if (!worth.includes(s.heading!)) s.heading = ''
  skills.sort((a, b) => Number(b.must) - Number(a.must))

  const originals = readBullets(tex)
  const bullets: BulletMatch[] = []
  for (const b of list(reply.bullets)) {
    const before = originals[Number(b.number) - 1]
    if (before === undefined || bullets.some((x) => x.before === before)) continue
    const after = checkBullet(before, String(b.text ?? ''), body, skills.map((s) => s.name))
    if (after) bullets.push({ before, after, reason: plainText(String(b.reason ?? '')).slice(0, 160) })
  }
  return { skills, bullets }
}
