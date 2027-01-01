import { useFonts } from 'expo-font'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AddFilm, useBoxInSight, type Adds } from '../../components/topTen/AddFilm'
import { ChooseFilms } from '../../components/topTen/ChooseFilms'
import { FilmTicket, type TicketFilm } from '../../components/topTen/FilmTicket'
import { TakenOut } from '../../components/topTen/TakenOut'
import { TopTenBoard } from '../../components/topTen/TopTenBoard'
import { TopTenMinimal } from '../../components/topTen/TopTenMinimal'
import { TopTenTickets } from '../../components/topTen/TopTenTickets'
import { board, hand, print, topTenFonts } from '../../components/topTen/look'
import { Button, Chip, FormScroll, FromAriyoo, IconButton } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { haptic } from '../../lib/haptics'
import { WEB_URL } from '../../lib/profileOptions'
import { useScreenSize } from '../../lib/screenSize'
import { shareViewAsImage } from '../../lib/shareImage'
import { colors, radii, type } from '../../lib/theme'
import { FILMS_2026 } from '../../lib/topTen/films2026'
import { sameTitle } from '../../lib/topTen/find'
import { playsAbroad } from '../../lib/topTen/abroad'
import { play, settled, start, TOP, type Game, type Move } from '../../lib/topTen/game'
import { addedIn, forgetGame, keepGame, keptGame, type Look, type Own } from '../../lib/topTen/keep'
import { cleanName, closeness, compareLists, decodeList, linkable, listQuery, NAME_LENGTH, type FriendList } from '../../lib/topTen/link'
import { sharedFilms, type SharedFilm } from '../../lib/topTen/shared'

const LOOKS: { look: Look; label: string }[] = [
  { look: 'board', label: 'Letter board' },
  { look: 'tickets', label: 'Tickets' },
  { look: 'minimal', label: 'Minimal' }
]
const LINES = ['fight me about number 4', 'number 1 is not up for debate', 'yes, in that order', 'I said what I said']

/** Someone's name in a sentence, or "your friend" when the link has none. */
const called = (friend: FriendList) => friend.name || 'your friend'

// "My top 10 of 2026" (ariyoo.app/twotickets/top10): choose from twenty films, then two at a time, tap the one you
// liked more, until the ten sort themselves out; then a card to share and a link that asks a friend to beat it. Open to
// everyone, no account. Nobody's list is sent anywhere, and it works without the server; only the films people add by hand
// are looked up there and shared with the next person (lib/topTen/shared.ts). The rules are in lib/topTen.
export default function TopTenScreen() {
  const params = useLocalSearchParams<{ with?: string; also?: string }>()
  const code = typeof params.with === 'string' ? params.with : ''
  const also = typeof params.also === 'string' ? params.also : ''
  const [fontsReady, fontsFailed] = useFonts(topTenFonts)
  if (!fontsReady && !fontsFailed) return <View style={styles.screen} />
  // A new link is a new game.
  return <TopTen key={`${code}&${also}`} code={code} also={also} />
}

// How long a friend's list waits for the films others added, when it has some.
const FRIENDS_FILMS_MS = 4000

function TopTen({ code, also }: { code: string; also: string }) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user } = useAuth()
  const from = also ? `${code}&${also}` : code
  const [kept] = useState(() => keptGame(FILMS_2026, from))
  // Every game so far, newest last: Undo goes back one. Choosing films needs no Undo: a second tap takes one out.
  const [history, setHistory] = useState<Game[]>(() => (kept ? [kept.game] : []))
  const [own, setOwn] = useState<Own[]>(kept?.own || [])
  // The films this person added by hand, ours among them: theirs to change or take out, unlike anyone else's.
  const [added, setAdded] = useState(() => addedIn(kept))
  // The film just taken out, with everything as it was before, for a moment: Undo puts it back in its old place.
  const [out, setOut] = useState<{ title: string; history: Game[]; own: Own[]; added: number[] } | null>(null)
  const noWayBack = useCallback(() => setOut(null), [])
  const [name, setName] = useState(kept?.name || cleanName(user?.name?.split(' ')[0] || ''))
  const [look, setLook] = useState<Look>(LOOKS.find((option) => option.look === kept?.look)?.look ?? 'board')
  const game = history[history.length - 1] as Game | undefined
  // The films others added, once the server has answered. Until then, and without it, the game has the app's own.
  const [shared, setShared] = useState<SharedFilm[]>([])
  const [waiting, setWaiting] = useState(Boolean(also))
  useEffect(() => {
    let live = true
    const enough = setTimeout(() => live && setWaiting(false), FRIENDS_FILMS_MS)
    sharedFilms().then((films) => {
      if (!live) return
      setShared(films)
      setWaiting(false)
    })
    return () => {
      live = false
      clearTimeout(enough)
    }
  }, [])
  const filmOf = useMemo(() => new Map<number, TicketFilm>([...FILMS_2026, ...shared, ...own].map((f) => [f.id, f])), [shared, own])
  const friend = useMemo(() => (code ? decodeList(code, [...filmOf.values()], also) : null), [code, also, filmOf])
  // What the pages lay out: a film the player typed before we had it isn't offered a second time.
  const films = useMemo(() => [...FILMS_2026, ...shared.filter((film) => film.added || friend?.top.includes(film.id))].filter((film) => !own.some((mine) => mine.id !== film.id && sameTitle(mine.title, film.title))), [shared, own, friend])
  const others = game ? films.filter((film): film is SharedFilm => 'added' in film && !game.shown.includes(film.id)) : []

  useEffect(() => {
    if (!game) return
    // The others' films in this game are kept with it, so it opens again without the server.
    const theirs = shared.filter((film) => game.shown.includes(film.id) && !own.some((mine) => mine.id === film.id))
    keepGame({ game, own: [...own, ...theirs], name, code: from, look, added })
  }, [game, own, shared, name, from, look, added])

  const move = (next: Move) => {
    noWayBack()
    setHistory((all) => {
      const now = all[all.length - 1]
      const after = play(now, next, films)
      if (after === now) return all
      return now.phase === 'choose' && after.phase === 'choose' ? [...all.slice(0, -1), after] : [...all, after]
    })
  }
  const hold = (film: Own, instead = film.id) => setOwn((all) => {
    const rest = all.filter((mine) => mine.id !== film.id && mine.id !== instead)
    return FILMS_2026.some((ours) => ours.id === film.id) ? rest : [...rest, film]
  })
  // Undo doesn't go back past a correction: the film as it was isn't there any more.
  const fix = (next: Move) => setHistory((all) => [play(all[all.length - 1], next, films)])
  const adds: Adds = {
    mine: game ? added.filter((id) => game.shown.includes(id)).map((id) => filmOf.get(id)!) : [],
    others,
    onAdd: (film, byHand) => {
      hold(film)
      if (byHand) setAdded((all) => (all.includes(film.id) ? all : [...all, film.id]))
      move({ type: 'add', id: film.id })
    },
    onChange: (was, film) => {
      noWayBack()
      hold(film, was)
      // Corrected to a film that is in already: that one stays what it was, theirs or not.
      const merged = film.id !== was && game?.picked.includes(film.id)
      setAdded((all) => (merged ? all.filter((id) => id !== was) : [...new Set(all.map((id) => (id === was ? film.id : id)))]))
      if (film.id !== was) fix({ type: 'swap', from: was, to: film.id })
    },
    onRemove: (id) => {
      setOut({ title: filmOf.get(id)!.title, history, own, added })
      setOwn((all) => all.filter((mine) => mine.id !== id))
      setAdded((all) => all.filter((mine) => mine !== id))
      fix({ type: 'drop', id })
    }
  }
  const bar = out && (
    <TakenOut
      title={out.title}
      onGone={noWayBack}
      onUndo={() => {
        setHistory(out.history)
        setOwn(out.own)
        setAdded(out.added)
        noWayBack()
      }}
    />
  )
  const leave = () => (router.canGoBack() ? router.back() : router.replace(user ? '/(tabs)/home' : '/welcome'))

  if (!game) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={[styles.intro, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
        <IconButton icon="close" size={42} onPress={leave} accessibilityLabel="Close" style={{ alignSelf: 'flex-end' }} />
        <View style={styles.introText}>
          <Text style={styles.scribble}>{friend ? `${called(friend)} went first` : 'the year in films, yours'}</Text>
          <Text style={styles.headline} maxFontSizeMultiplier={1.15} accessibilityRole="header">MY TOP 10{'\n'}OF 2026</Text>
          <Text style={styles.lead}>Choose your films. Then two at a time: tap the one you liked more, until your ten are in order.</Text>
          {friend && <Text style={styles.lead}>Then see how close you are to {called(friend)}. No peeking at their list yet.</Text>}
          {!!code && !friend && !waiting && <Text style={styles.lead}>That link was cut short, so there’s no list to compare with. You can still make yours.</Text>}
        </View>
        <Button title="Start" loading={waiting} onPress={() => setHistory([start(films, friend?.top, Math.floor(Math.random() * 2 ** 31), playsAbroad())])} />
        <Text style={[type.small, { textAlign: 'center' }]}>
          {films.length} films, from Drishyam 3 to The Odyssey. No sign-up.
        </Text>
        <FromAriyoo />
      </ScrollView>
    )
  }

  if (game.phase === 'choose') return <ChooseFilms game={game} films={films} adds={adds} bar={bar} filmOf={filmOf} friend={friend && called(friend)} onMove={move} onLeave={leave} />

  if (game.phase === 'done') {
    return (
      <Finished
        game={game}
        filmOf={filmOf}
        adds={adds}
        bar={bar}
        friend={friend}
        name={name}
        look={look}
        signedIn={Boolean(user)}
        onName={setName}
        onLook={setLook}
        onMove={move}
        onAgain={() => {
          forgetGame()
          setOwn([])
          setAdded([])
          noWayBack()
          setHistory([])
        }}
        onLeave={leave}
        onJoin={user ? leave : () => router.replace('/welcome')}
      />
    )
  }
  return <Playing game={game} filmOf={filmOf} bar={bar} onMove={move} onUndo={() => (history.length > 1 ? setHistory((all) => all.slice(0, -1)) : move({ type: 'films' }))} onLeave={leave} />
}

function useStill() {
  const [still, setStill] = useState(false)
  useEffect(() => {
    let live = true
    AccessibilityInfo.isReduceMotionEnabled().then((on) => live && setStill(on)).catch(() => null)
    return () => {
      live = false
    }
  }, [])
  return still
}

function Playing({ game, filmOf, bar, onMove, onUndo, onLeave }: { game: Game; filmOf: Map<number, TicketFilm>; bar: ReactNode; onMove: (move: Move) => void; onUndo: () => void; onLeave: () => void }) {
  const insets = useSafeAreaInsets()
  const { width, height } = useScreenSize()
  const still = useStill()
  // The tapped film, for the moment its stamp shows. A ref too: a second quick tap must not count for the next pair.
  const [picked, setPicked] = useState<number | null>(null)
  const busy = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const pair = game.pair!
  const back = pair.every((id) => game.answers.some((answer) => answer.includes(id)))
  const places = settled(game)
  const size = Math.min(TOP, game.picked.length)
  const ticketHeight = Math.max(118, Math.min(190, (height - insets.top - insets.bottom - 290) / 2))

  function pick(id: number) {
    if (busy.current) return
    busy.current = true
    haptic.swipe()
    setPicked(id)
    timer.current = setTimeout(() => {
      busy.current = false
      setPicked(null)
      onMove({ type: 'pick', id })
    }, still ? 120 : 260)
  }
  const other = (next: () => void) => () => {
    if (busy.current) return
    haptic.tap()
    next()
  }

  return (
    <View style={[styles.screen, styles.play, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.bar}>
        <IconButton icon="arrow-undo" size={42} onPress={other(onUndo)} accessibilityLabel="Undo the last tap" />
        <Text style={styles.barText} accessibilityLiveRegion="polite">
          {back ? 'THEY’RE BACK. WHICH ONE?' : 'WHICH DID YOU LIKE MORE?'}
        </Text>
        <IconButton icon="close" size={42} onPress={onLeave} accessibilityLabel="Close" />
      </View>

      <ScrollView contentContainerStyle={styles.table} style={{ overflow: 'visible' }}>
        {pair.map((id, i) => {
          const film = filmOf.get(id)!
          const fate = picked === null ? null : picked === id ? ('picked' as const) : ('passed' as const)
          return (
            <View key={i} style={{ gap: 14 }}>
              {i === 1 && <Text style={styles.or}>or</Text>}
              <FilmTicket key={`${id}-${game.answers.length}`} film={film} width={width - 36} height={ticketHeight} fate={fate} still={still} from={i ? 'right' : 'left'} onPress={() => pick(id)} />
            </View>
          )
        })}
      </ScrollView>

      {bar}
      <Text style={styles.note} maxFontSizeMultiplier={1.25}>{places.size === 0 ? 'sorting out your ten…' : `${places.size} of ${size} in their seats`}</Text>

      {/* The ten seats: each is taken once its film's place is certain. */}
      <View style={styles.seats} accessible accessibilityLabel={`${places.size} of ${size} places settled`}>
        {Array.from({ length: TOP }, (_, i) => {
          const taken = places.has(i + 1)
          return (
            <View key={i} style={[styles.seat, taken && styles.seatTaken, i >= size && { opacity: 0.25 }]}>
              <Text style={[styles.seatText, taken && { color: colors.onLime }]} maxFontSizeMultiplier={1.3}>{i + 1}</Text>
            </View>
          )
        })}
      </View>
    </View>
  )
}

function Finished({ game, filmOf, adds, bar, friend, name, look, signedIn, onName, onLook, onMove, onAgain, onLeave, onJoin }: {
  game: Game
  filmOf: Map<number, TicketFilm>
  adds: Adds
  bar: ReactNode
  friend: FriendList | null
  name: string
  look: Look
  signedIn: boolean
  onName: (name: string) => void
  onLook: (look: Look) => void
  onMove: (move: Move) => void
  onAgain: () => void
  onLeave: () => void
  onJoin: () => void
}) {
  const insets = useSafeAreaInsets()
  const card = useRef<View>(null)
  const { page, onPanel, onGrow } = useBoxInSight()
  const sharing = useRef(false)
  const [busy, setBusy] = useState(false)
  // The picture that is ready and waits for one more tap (a browser on a slow phone).
  const [again, setAgain] = useState<string | null>(null)
  const [moving, setMoving] = useState(false)
  const films = game.top.map((id) => filmOf.get(id)!)
  const titles = films.map((film) => film.title)
  const who = cleanName(name)
  const link = `${WEB_URL}/top10/${listQuery(game.top, who)}`
  const canLink = linkable(game.top) >= 2
  const text = `My top ${titles.length} of 2026. Number 1 is ${titles[0]}. Make yours and see how close we are: ${canLink ? link : `${WEB_URL}/top10/`}`
  const line = titles.length >= 4 ? LINES[Math.abs(game.top[0]) % LINES.length] : 'small list, big opinions'
  // Another look, name or order is another picture: one made before the change is never shared.
  const picture = [look, who, ...titles].join('|')

  async function sharePicture() {
    if (sharing.current) return
    sharing.current = true
    setBusy(true)
    try {
      setAgain((await shareViewAsImage(card, { text, title: 'My top 10 of 2026', about: picture })) === 'again' ? picture : null)
    } finally {
      sharing.current = false
      setBusy(false)
    }
  }

  const looks = (
    <View style={styles.looks} accessibilityRole="radiogroup" accessibilityLabel="Look of the picture">
      {LOOKS.map((option) => <Chip key={option.look} label={option.label} selected={look === option.look} onPress={() => onLook(option.look)} accessibilityRole="radio" />)}
    </View>
  )

  return (
    <View style={styles.screen}>
      <FormScroll page={page} style={{ flex: 1 }} contentContainerStyle={[styles.done, { paddingTop: insets.top + 12 }]}>
        <View style={styles.doneTop}>
          {friend ? <View style={{ flex: 1 }} /> : looks}
          <IconButton icon="close" size={42} onPress={onLeave} accessibilityLabel="Close" />
        </View>
        {friend && <Against friend={friend} game={game} filmOf={filmOf} />}
        {friend && looks}

        <View style={{ alignSelf: 'center' }}>
          {look === 'tickets' && <TopTenTickets ref={card} films={films} name={who} line={line} />}
          {look === 'minimal' && <TopTenMinimal ref={card} films={films} name={who} />}
          {look === 'board' && <TopTenBoard ref={card} titles={films.map((film) => film.short || film.title)} name={who} line={line} />}
        </View>

        <TextInput
          style={styles.input}
          value={name}
          onChangeText={onName}
          maxLength={NAME_LENGTH}
          placeholder="First name (optional)"
          placeholderTextColor={colors.faint}
          accessibilityLabel="First name for the card"
          autoCorrect={false}
        />
        <Button title="Dare a friend to beat it" icon="paper-plane-outline" variant="secondary" onPress={() => Share.share({ message: text }).catch(() => null)} />
        <Text style={[type.small, { textAlign: 'center' }]}>The link holds your ten and the name above. Your friend sees them after making their own.</Text>

        <View style={styles.panel} onLayout={onPanel}>
          <Text style={styles.panelTitle}>NOT QUITE RIGHT?</Text>
          {moving ? (
            game.top.map((id, i) => (
              <View key={id} style={styles.moveRow}>
                <Text style={styles.moveNumber}>{i + 1}</Text>
                <Text style={styles.moveTitle} numberOfLines={1}>{titles[i]}</Text>
                {i > 0 && <IconButton icon="arrow-up" size={40} onPress={() => onMove({ type: 'up', at: i })} accessibilityLabel={`Move ${titles[i]} up`} />}
              </View>
            ))
          ) : (
            <Button title="Move a film up" variant="secondary" size="md" onPress={() => setMoving(true)} />
          )}
          <Button title="Add or drop films" variant="secondary" size="md" onPress={() => onMove({ type: 'films' })} />
          <AddFilm films={[...filmOf.values()]} picked={game.picked} adds={adds} onGrow={onGrow} />
        </View>

        <Button title={signedIn ? 'Back to TwoTickets' : 'Find people with your taste'} variant="secondary" icon="arrow-forward" onPress={onJoin} />
        <Button title="Start again" variant="ghost" onPress={onAgain} />
        <FromAriyoo />
      </FormScroll>

      {/* Always in sight: the picture is as tall as many phones. */}
      <View style={[styles.foot, { paddingBottom: insets.bottom + 12 }]}>
        {bar}
        {again === picture && <Text style={styles.again} accessibilityRole="alert">Your picture is ready. Tap once more to share it.</Text>}
        <Button title="Share the picture" icon="image-outline" loading={busy} onPress={sharePicture} />
      </View>
    </View>
  )
}

// Your ten next to the friend's, once yours is done.
function Against({ friend, game, filmOf }: { friend: FriendList; game: Game; filmOf: Map<number, TicketFilm> }) {
  const result = compareLists(friend.top, game.top)
  const title = (id: number) => filmOf.get(id)?.title || ''
  const them = called(friend)
  return (
    <View style={styles.panel}>
      <Text style={styles.scribble}>you and {them}</Text>
      <Text style={styles.percent} maxFontSizeMultiplier={1.3}>{result.percent}%</Text>
      <Text style={styles.lead}>{closeness(result.percent)}</Text>
      <View style={styles.sideRow}>
        <Text style={[styles.side, styles.sideHead]}>YOU</Text>
        <Text style={[styles.side, styles.sideHead]} numberOfLines={1}>{them.toUpperCase()}</Text>
      </View>
      {Array.from({ length: Math.max(game.top.length, friend.top.length) }, (_, i) => (
        <View key={i} style={styles.sideRow}>
          {[game.top[i], friend.top[i]].map((id, side) => (
            <Text key={side} style={[styles.side, id !== undefined && result.both.some((f) => f.id === id) && styles.sideBoth]} numberOfLines={2}>
              {id === undefined ? '' : `${i + 1}  ${title(id)}`}
            </Text>
          ))}
        </View>
      ))}
      {result.missing !== null && <Text style={type.body}>Ask {them} about {title(result.missing)}. It’s their number {friend.top.indexOf(result.missing) + 1}, and it isn’t on your list.</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, overflow: 'hidden' },
  intro: { flexGrow: 1, paddingHorizontal: 24, gap: 14 },
  introText: { flex: 1, justifyContent: 'center', gap: 12, paddingVertical: 24 },
  scribble: { fontFamily: hand, fontSize: 32, lineHeight: 34, color: colors.peach, transform: [{ rotate: '-2deg' }], alignSelf: 'flex-start' },
  headline: { fontFamily: board, fontSize: 58, lineHeight: 68, color: colors.text, letterSpacing: 0.5 },
  lead: { ...type.body, fontSize: 17, lineHeight: 25 },
  play: { paddingHorizontal: 18 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barText: { flex: 1, textAlign: 'center', fontFamily: print, fontSize: 16, lineHeight: 21, letterSpacing: 0.6, color: colors.text },
  table: { flexGrow: 1, justifyContent: 'center', paddingVertical: 12 },
  or: { fontFamily: hand, fontSize: 38, lineHeight: 38, color: colors.text, textAlign: 'center', transform: [{ rotate: '-5deg' }], marginBottom: 6 },
  note: { fontFamily: hand, fontSize: 28, lineHeight: 50, marginBottom: 12, color: colors.soft, textAlign: 'center' },
  seats: { flexDirection: 'row', gap: 5 },
  seat: { flex: 1, height: 30, borderTopLeftRadius: 9, borderTopRightRadius: 8, borderBottomLeftRadius: 3, borderBottomRightRadius: 4, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  seatTaken: { backgroundColor: colors.lime, borderColor: colors.lime },
  seatText: { fontFamily: print, fontSize: 13, color: colors.faint },
  done: { paddingHorizontal: 20, paddingBottom: 28, gap: 14 },
  doneTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  looks: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  foot: { paddingHorizontal: 20, paddingTop: 12, gap: 10, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  input: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.sm, color: colors.text, paddingHorizontal: 16, paddingVertical: 13, fontSize: 16, minWidth: 0 },
  again: { ...type.body, color: colors.text, textAlign: 'center' },
  panel: { backgroundColor: colors.card, borderRadius: radii.sm, padding: 18, gap: 12, borderWidth: 1, borderColor: colors.border },
  panelTitle: { fontFamily: print, fontSize: 16, letterSpacing: 0.8, color: colors.text },
  moveRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 42 },
  moveNumber: { minWidth: 22, fontFamily: print, fontSize: 16, color: colors.muted },
  moveTitle: { flex: 1, fontFamily: print, fontSize: 16, color: colors.text },
  percent: { fontFamily: board, fontSize: 76, lineHeight: 90, color: colors.lime },
  sideRow: { flexDirection: 'row', gap: 12 },
  side: { flex: 1, fontFamily: print, fontSize: 14, lineHeight: 20, color: colors.muted },
  sideHead: { color: colors.text, letterSpacing: 1 },
  sideBoth: { color: colors.peach }
})
