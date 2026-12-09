import test from 'node:test'
import assert from 'node:assert/strict'
import { bottomOf, compareTaste, rankByTaste, rarityWeight, SHARED_FLOOR, topOf } from '../lib/tasteMatch.js'

const person = (love, hate, popularity = {}) => ({
  love: new Set(love),
  hate: new Set(hate),
  titles: new Map([...love, ...hate].map((id) => [id, `Film ${id}`])),
  popularity: new Map(Object.entries(popularity).map(([id, p]) => [Number(id), p]))
})

test('no films in common means no opinion (50%)', () => {
  assert.equal(compareTaste(person([1, 2], [3]), person([4], [5])).score, 50)
  assert.equal(compareTaste(null, person([1], [])).score, 50)
})

test('a score with nothing behind it says so (scored: false), so apps show no %', () => {
  assert.equal(compareTaste(person([1, 2], [3]), person([4], [5])).scored, false)
  assert.equal(compareTaste(null, person([1], [])).scored, false)
  assert.equal(compareTaste(person([1, 2], []), person([1], [])).scored, true, 'a film liked by both')
  assert.equal(compareTaste(person([1], []), person([], [1])).scored, true, 'a clash counts too')
})

test('shared likes and shared dislikes both raise the match; a shared dislike of a well-liked film counts more', () => {
  const me = person([1, 2], [3, 4])
  const likesOnly = compareTaste(me, person([1, 2], []))
  const dislikesOnly = compareTaste(me, person([], [3, 4]))
  assert.ok(likesOnly.score > 50)
  assert.ok(dislikesOnly.score > likesOnly.score) // most films are liked, so disliking one together is rarer
  assert.deepEqual(dislikesOnly.sharedHatedTitles.sort(), ['Film 3', 'Film 4'])
})

test('agreement is weighted by surprise: everyone loves it → little; it splits people → a lot', () => {
  const odds = new Map([[1, { pSeen: 0.95, pLove: 0.95 }], [2, { pSeen: 0.95, pLove: 0.5 }]])
  const me = person([1, 2], [])
  const onFavourite = compareTaste(me, person([1], []), { odds })
  const onDivisive = compareTaste(me, person([2], []), { odds })
  assert.ok(onDivisive.score > onFavourite.score)
  // Disagreeing about a film nearly everyone loves says more than disagreeing about a divisive one.
  const vsFavourite = compareTaste(person([1], []), person([], [1]), { odds })
  const vsDivisive = compareTaste(person([2], []), person([], [2]), { odds })
  assert.ok(vsFavourite.score < vsDivisive.score)
})

test('diary stars shade agreement: 8 and 9 is closer than 8 and 3', () => {
  const withStars = (love, hate, stars) => ({ ...person(love, hate), stars: new Map(Object.entries(stars).map(([k, v]) => [Number(k), v])) })
  const me = withStars([1, 2, 3], [], { 1: 8, 2: 8, 3: 8 })
  const close = compareTaste(me, withStars([1, 2, 3], [], { 1: 9, 2: 9, 3: 8 }))
  const far = compareTaste(me, withStars([1, 2, 3], [], { 1: 6, 2: 5, 3: 6 }))
  assert.ok(close.score > far.score)
})

test('both not having seen the same well-known films is a small bond; the confidence grows with evidence', () => {
  const pop = { 1: 88, 2: 86 }
  const a = { ...person([], [], pop), skip: new Set([1, 2]) }
  const b = { ...person([], [], pop), skip: new Set([1, 2]) }
  const r = compareTaste(a, b)
  assert.ok(r.score > 50)
  assert.equal(r.sharedUnseen.length, 2)
  assert.equal(r.confidence, 'low')
  const many = compareTaste(person([1, 2, 3, 4, 5, 6, 7, 8], [9, 10, 11, 12]), person([1, 2, 3, 4, 5, 6, 7, 8], [9, 10, 11, 12]))
  assert.equal(many.confidence, 'high')
  assert.ok(many.low < many.score && many.low > 50)
})

test('a taste profile matches people who share no films yet (a Ghibli fan and a Shinkai fan)', () => {
  const film = (id, title, year, genres, language, popularity) => [id, { id, title, year, genres, origin_language: language, popularity }]
  const films = new Map([
    film(1, 'Spirited Away', 2001, ['Animation'], 'Japanese', 86), film(2, 'My Neighbor Totoro', 1988, ['Animation'], 'Japanese', 55),
    film(3, "Howl's Moving Castle", 2004, ['Animation'], 'Japanese', 76), film(4, 'Your Name', 2016, ['Animation'], 'Japanese', 83),
    film(5, 'Weathering with You', 2019, ['Animation'], 'Japanese', 48), film(6, 'Suzume', 2022, ['Animation'], 'Japanese', 47),
    film(7, 'The Avengers', 2012, ['Action'], 'English', 86), film(8, 'The Dark Knight', 2008, ['Action'], 'English', 89),
    film(9, 'Black Panther', 2018, ['Action'], 'English', 83)
  ])
  const who = (love) => ({ ...person(love, []), films })
  const ghibli = who([1, 2, 3])
  const shinkai = who([4, 5, 6])
  const marvel = who([7, 8, 9])
  const near = compareTaste(ghibli, shinkai)
  const far = compareTaste(ghibli, marvel)
  assert.equal(near.sharedCount, 0)
  assert.equal(near.scored, true, 'no films in common, but their taste profiles still say something')
  assert.ok(near.score > far.score, `${near.score} vs ${far.score}`)
  assert.ok(near.reasons.some((r) => /Japanese|animation/i.test(r)), near.reasons.join('; '))
})

test('one liked what the other disliked lowers the match', () => {
  const r = compareTaste(person([1, 2, 3], []), person([], [1, 2, 3]))
  assert.ok(r.score < 50)
  assert.equal(r.conflicts, 3)
})

test('more shared films beats one lucky overlap', () => {
  const me = person([1, 2, 3, 4, 5, 6], [7, 8, 9, 10])
  const lucky = compareTaste(me, person([1], []))
  const real = compareTaste(me, person([1, 2, 3, 4, 5], [7, 8, 9]))
  assert.ok(real.score > lucky.score)
  assert.equal(real.sharedCount, 8)
})

test('agreeing on an obscure film counts more than on a blockbuster, and is listed first', () => {
  const pop = { 1: 90, 2: 35 }
  const me = person([1, 2], [], pop)
  assert.ok(compareTaste(me, person([2], [], pop)).score > compareTaste(me, person([1], [], pop)).score)
  assert.deepEqual(compareTaste(me, person([1, 2], [], pop)).sharedLovedTitles, ['Film 2', 'Film 1'])
  assert.equal(rarityWeight(90), 1)
  assert.equal(rarityWeight(35), 2)
})

test('ranking: match % first, then shared picks, then films in common', () => {
  const cards = [
    { id: 'a', score: 70, sharedCount: 9 },
    { id: 'b', score: 80, sharedCount: 2 },
    { id: 'c', score: 70, sharedCount: 12 },
    { id: 'd', score: 70, sharedCount: 1, sharedPickCount: 1 }
  ].sort(rankByTaste)
  assert.deepEqual(cards.map((c) => c.id), ['b', 'd', 'c', 'a'])
})

test('the same all-time favourite raises the match and is reported as "same"', () => {
  const me = { ...person([1], []), favorite: 9 }
  const plain = compareTaste(me, person([1], []))
  const r = compareTaste(me, { ...person([1], []), favorite: 9 })
  assert.equal(r.favorite.relation, 'same')
  assert.ok(r.score > plain.score)
})

test('liking or disliking the other person\'s favourite moves the match', () => {
  const them = { ...person([1], []), favorite: 7 }
  const liked = compareTaste(person([1, 7], []), them)
  const disliked = compareTaste(person([1], [7]), them)
  const unrated = compareTaste(person([1], []), them)
  assert.equal(liked.favorite.relation, 'you_liked')
  assert.equal(disliked.favorite.relation, 'you_disliked')
  assert.equal(unrated.favorite.relation, 'not_rated')
  assert.ok(liked.score > unrated.score)
  assert.ok(disliked.score < unrated.score)
})

// Picks: two films you love most, two you can't stand ----------------------------------------------
const catalog = new Map(
  [
    [1, 'Interstellar', 2014, ['Sci-Fi'], 'English', 95],
    [2, 'Inception', 2010, ['Sci-Fi'], 'English', 94],
    [3, 'Paris, Texas', 1984, ['Drama'], 'English', 50],
    [4, 'Spirited Away', 2001, ['Animation'], 'Japanese', 86],
    [5, 'My Neighbor Totoro', 1988, ['Animation'], 'Japanese', 55],
    [6, 'Joji', 2021, ['Crime', 'Drama'], 'Malayalam', 55],
    [7, 'Dunkirk', 2017, ['War'], 'English', 80],
    [8, 'Kumbalangi Nights', 2019, ['Drama'], 'Malayalam', 70],
    [9, 'The Avengers', 2012, ['Action'], 'English', 86],
    [10, 'Black Panther', 2018, ['Action'], 'English', 83],
    [11, 'Hereditary', 2018, ['Horror'], 'English', 70],
    [12, 'Amélie', 2001, ['Romance'], 'French', 76]
  ].map(([id, title, year, genres, origin_language, popularity]) => [id, { id, title, year, genres, origin_language, popularity }])
)
const fan = (top, love = [], hate = [], bottom = []) => ({
  top,
  bottom,
  love: new Set(love),
  hate: new Set(hate),
  skip: new Set(),
  films: catalog,
  titles: new Map([...catalog].map(([id, f]) => [id, `${f.title} (${f.year})`])),
  popularity: new Map([...catalog].map(([id, f]) => [id, f.popularity]))
})

test('picks: every shared pick, loved or hated, raises the match, with a floor for each count', () => {
  const me = fan([3, 6], [], [], [9, 1])
  const scores = [
    compareTaste(me, fan([8, 12], [], [], [10, 2])),
    compareTaste(me, fan([8, 12], [], [], [10, 9])),
    compareTaste(me, fan([8, 6], [], [], [10, 9])),
    compareTaste(me, fan([8, 6], [], [], [1, 9])),
    compareTaste(me, fan([3, 6], [], [], [1, 9]))
  ]
  scores.forEach((r, k) => {
    assert.equal(r.sharedPickCount, k)
    // The floor is a little lower for less telling films (never below 3/4 of it).
    if (k) assert.ok(r.score >= Math.round((0.5 + (SHARED_FLOOR[k] - 0.5) * 0.75) * 100), `${k} shared: ${r.score}`)
    if (k) assert.ok(r.score > scores[k - 1].score, `${k} shared beats ${k - 1}: ${r.score} vs ${scores[k - 1].score}`)
  })
  assert.equal(scores[4].reasons[0], 'Same two films you love most, and the same two you can’t stand')
  assert.deepEqual(scores[3].sharedBottomTitles, ['The Avengers (2012)', 'Interstellar (2014)'], "hated picks in the viewer's order")
  assert.deepEqual(scores[3].sharedTopTitles, ['Joji (2021)'])
})

test('picks: a film you both can\'t stand counts at least as much as one you both love', () => {
  const hated = compareTaste(fan([3], [], [], [9]), fan([12], [], [], [9]))
  const loved = compareTaste(fan([3, 6]), fan([12, 6]))
  assert.equal(hated.sharedBottomCount, 1)
  assert.ok(hated.score >= loved.score, `hated ${hated.score} vs loved ${loved.score}`)
  assert.ok(hated.score >= 75)
  assert.equal(hated.reasons[0], 'You both can’t stand The Avengers')
  // Both hating a famous film says more than both hating one few people know.
  const famous = compareTaste(fan([3], [], [], [1]), fan([12], [], [], [1]))
  const obscure = compareTaste(fan([3], [], [], [11]), fan([12], [], [], [11]))
  assert.ok(famous.score >= obscure.score, `famous ${famous.score} vs obscure ${obscure.score}`)
})

test('picks: two shared picks outrank a long run of agreeing on daily films', () => {
  const daily = [20, 21, 22, 23, 24, 25, 26, 27]
  const picks = compareTaste(fan([3, 6], daily.slice(0, 2), [], [9]), fan([6, 12], [], [], [9]))
  const ratingsOnly = compareTaste(fan([3, 6], daily), fan([9, 10], daily))
  assert.ok(picks.score > ratingsOnly.score, `${picks.score} vs ${ratingsOnly.score}`)
})

test('picks: the same film loved most counts most; a film everyone loves counts less than a rare one', () => {
  const sameNumberOne = compareTaste(fan([3, 9]), fan([3, 10]))
  const sharedLower = compareTaste(fan([9, 3]), fan([10, 3]))
  assert.ok(sameNumberOne.score > sharedLower.score)
  assert.equal(sameNumberOne.reasons[0], 'You both love Paris, Texas most')
  assert.equal(sharedLower.reasons[0], 'You both love Paris, Texas, one of your top two')
  const rare = compareTaste(fan([9, 3]), fan([10, 3]))
  const popular = compareTaste(fan([9, 1]), fan([10, 1]))
  assert.ok(rare.score > popular.score, `rare ${rare.score} vs popular ${popular.score}`)
  assert.equal(sameNumberOne.favorite.relation, 'same')
})

test('picks: the same director or franchise counts partly, loved or hated, and says so', () => {
  const nolan = compareTaste(fan([1, 6]), fan([7, 12]))
  const nobody = compareTaste(fan([11, 6]), fan([7, 12]))
  assert.ok(nolan.score > nobody.score)
  assert.equal(nolan.sharedPickCount, 0)
  assert.ok(nolan.reasons.includes('The films you love share a director: Christopher Nolan'), nolan.reasons.join('; '))
  const ghibli = compareTaste(fan([4]), fan([5]))
  assert.ok(ghibli.reasons.some((r) => /Studio Ghibli film/.test(r)), ghibli.reasons.join('; '))
  const hateNolan = compareTaste(fan([3], [], [], [1]), fan([12], [], [], [7]))
  const hateNobody = compareTaste(fan([3], [], [], [11]), fan([12], [], [], [7]))
  assert.ok(hateNolan.score > hateNobody.score)
  assert.ok(hateNolan.reasons.includes('You both can’t stand a Christopher Nolan film'), hateNolan.reasons.join('; '))
})

test('picks: one loving the film the other can\'t stand pulls the match down, and is kept apart from the reasons', () => {
  const base = compareTaste(fan([3, 6]), fan([12], [], [], [11]))
  const clash = compareTaste(fan([3, 6]), fan([12], [], [], [6]))
  assert.ok(clash.score < base.score, `${clash.score} vs ${base.score}`)
  assert.deepEqual(clash.pickClashTitles, ['Joji (2021)'])
  assert.ok(!clash.reasons.some((r) => /Joji/.test(r)))
  // A shared pick still sets a floor, lowered by the clash.
  const both = compareTaste(fan([3, 6], [], [], [9]), fan([12], [], [], [9, 6]))
  assert.ok(both.score >= 55 && both.score < compareTaste(fan([3, 6], [], [], [9]), fan([12], [], [], [9])).score)
})

test('picks: rating the other\'s picks the same way lifts, the other way lowers; only good news is a reason', () => {
  const base = compareTaste(fan([6, 3]), fan([9]))
  const loved = compareTaste(fan([6, 3]), fan([9], [6]))
  const disliked = compareTaste(fan([6, 3]), fan([9], [], [6]))
  assert.ok(loved.score > base.score && disliked.score < base.score)
  assert.deepEqual(loved.reasons, ['They loved Joji, one of your top two'])
  assert.deepEqual(disliked.reasons, [])
  const hatedBase = compareTaste(fan([3], [], [], [9]), fan([12]))
  const alsoHated = compareTaste(fan([3], [], [], [9]), fan([12], [], [9]))
  const lovedMyHate = compareTaste(fan([3], [], [], [9]), fan([12], [9]))
  assert.ok(alsoHated.score > hatedBase.score && lovedMyHate.score < hatedBase.score)
  assert.deepEqual(alsoHated.reasons, ['They didn’t like The Avengers either'])
})

test('picks: people from before them count their favourite as the film they love most; lists are cleaned', () => {
  assert.deepEqual(topOf({ favorite: 7 }), [7])
  assert.deepEqual(topOf({ top: [3, 3, 4, 5], favorite: 9 }), [3, 4], 'only two loved picks count')
  assert.deepEqual(topOf({}), [])
  assert.deepEqual(bottomOf({ top: [3], bottom: [3, 8, 8, 9, 10] }), [8, 9], 'never a loved pick; two at most')
  const r = compareTaste({ ...fan([]), favorite: 3 }, { ...fan([]), top: [3, 4] })
  assert.equal(r.sharedTopCount, 1)
})

test('why you match names the most surprising film you agree on, and only when it is news', () => {
  const odds = new Map([
    [1, { pSeen: 0.95, pLove: 0.95 }], // everyone loves it
    [2, { pSeen: 0.95, pLove: 0.85 }], // most people love it
    [3, { pSeen: 0.9, pLove: 0.5 }] // splits people
  ])
  const bothHate2 = compareTaste(person([1], [2]), person([1], [2]), { odds })
  assert.ok(bothHate2.reasons.includes('You both didn’t like Film 2, which most people love'), bothHate2.reasons.join(' / '))
  const bothLove3 = compareTaste(person([1, 3], []), person([1, 3], []), { odds })
  assert.ok(bothLove3.reasons.includes('You both loved Film 3, a film that splits people'))
  const onlyTheFavourite = compareTaste(person([1], []), person([1], []), { odds })
  assert.ok(!onlyTheFavourite.reasons.some((r) => r.startsWith('You both loved')), 'both loving what everyone loves is no news')
  // Already named as a shared pick: not repeated.
  const picks = compareTaste({ ...person([1], [2]), bottom: [2] }, { ...person([1], [2]), bottom: [2] }, { odds })
  assert.equal(picks.reasons.filter((r) => r.includes('Film 2')).length, 1)
})

test('seen it, so-so: counts as seen, never as liked or not', () => {
  const odds = new Map([[1, { pSeen: 0.2, pLove: 0.6 }], [2, { pSeen: 0.2, pLove: 0.6 }]])
  const so = (extra) => ({ ...person([], []), meh: new Set([1, 2]), ...extra })
  const bothSoSo = compareTaste(so(), so(), { odds })
  assert.ok(bothSoSo.score > 50, 'both saw the same rarely-seen films')
  assert.equal(bothSoSo.sharedLovedTitles.length + bothSoSo.sharedHatedTitles.length, 0)
  assert.equal(bothSoSo.sharedUnseen.length, 0, 'so-so is not "haven\'t seen"')
  // One so-so, one liked it: a seen-it bond too, never a clash.
  const soSoVsLiked = compareTaste(so(), person([1, 2], []), { odds })
  assert.ok(soSoVsLiked.score > 50)
  // So-so against "haven't seen" is seen against unseen: a small sign against.
  const soSoVsUnseen = compareTaste(so(), { ...person([], []), skip: new Set([1, 2]) }, { odds })
  assert.ok(soSoVsUnseen.score < 50)
  // Far smaller than a real agreement on the same films.
  assert.ok(compareTaste(person([1, 2], []), person([1, 2], []), { odds }).score > bothSoSo.score)
})

test('so-so with stars: close stars count a little, far stars a little against', () => {
  const withStars = (stars) => ({ ...person([], []), meh: new Set([1, 2]), stars: new Map(Object.entries(stars).map(([k, v]) => [Number(k), v])) })
  const close = compareTaste(withStars({ 1: 5, 2: 6 }), withStars({ 1: 5, 2: 6 }))
  const far = compareTaste(withStars({ 1: 5, 2: 6 }), withStars({ 1: 1, 2: 10 }))
  assert.ok(close.score > far.score)
})
