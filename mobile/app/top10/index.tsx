import { useFonts } from 'expo-font'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FilmTicket, type TicketFilm } from '../../components/topTen/FilmTicket'
import { BOARD_W, TopTenBoard } from '../../components/topTen/TopTenBoard'
import { board, hand, print, topTenFonts } from '../../components/topTen/look'
import { Button, FormScroll, FromAriyoo, IconButton } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { haptic } from '../../lib/haptics'
import { WEB_URL } from '../../lib/profileOptions'
import { useScreenSize } from '../../lib/screenSize'
import { shareViewAsImage } from '../../lib/shareImage'
import { colors, radii, type } from '../../lib/theme'
import { FILMS_2026 } from '../../lib/topTen/films2026'
import { hasMore, play, settled, start, TOP, type Game, type Move } from '../../lib/topTen/game'
import { forgetGame, keepGame, keptGame } from '../../lib/topTen/keep'
import { cleanName, closeness, compareLists, decodeList, encodeList, NAME_LENGTH, type FriendList } from '../../lib/topTen/link'

type Own = { id: number; title: string }

const LINES = ['fight me about number 4', 'number 1 is not up for debate', 'yes, in that order', 'I said what I said']

/** Someone's name in a sentence, or "your friend" when the link has none. */
const called = (friend: FriendList) => friend.name || 'your friend'

// "My top 10 of 2026" (ariyoo.app/twotickets/top10): two films, tap the one you liked more, until the ten sort
// themselves out; then a card to share and a link that asks a friend to beat it. Open to everyone, no account,
// nothing sent to the server. The rules are in lib/topTen.
export default function TopTenScreen() {
  const params = useLocalSearchParams<{ with?: string }>()
  const code = typeof params.with === 'string' ? params.with : ''
  const [fontsReady, fontsFailed] = useFonts(topTenFonts)
  if (!fontsReady && !fontsFailed) return <View style={styles.screen} />
  // A new link is a new game.
  return <TopTen key={code} code={code} />
}

function TopTen({ code }: { code: string }) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user } = useAuth()
  const friend = useMemo(() => (code ? decodeList(code, FILMS_2026) : null), [code])
  const [kept] = useState(() => keptGame(FILMS_2026, code))
  // Every game so far, newest last: Undo goes back one.
  const [history, setHistory] = useState<Game[]>(() => (kept ? [kept.game] : []))
  const [own, setOwn] = useState<Own[]>(kept?.own || [])
  const [name, setName] = useState(kept?.name || cleanName(user?.name?.split(' ')[0] || ''))
  const game = history[history.length - 1] as Game | undefined
  const filmOf = useMemo(() => new Map<number, TicketFilm>([...FILMS_2026, ...own].map((f) => [f.id, f])), [own])

  useEffect(() => {
    if (game) keepGame({ game, own, name, code })
  }, [game, own, name, code])

  const move = (next: Move) => setHistory((all) => {
    const now = all[all.length - 1]
    const after = play(now, next, FILMS_2026)
    return after === now ? all : [...all, after]
  })
  const leave = () => (router.canGoBack() ? router.back() : router.replace(user ? '/(tabs)/home' : '/welcome'))

  if (!game) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={[styles.intro, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
        <IconButton icon="close" size={42} onPress={leave} accessibilityLabel="Close" style={{ alignSelf: 'flex-end' }} />
        <View style={styles.introText}>
          <Text style={styles.scribble}>{friend ? `${called(friend)} went first` : 'the year in films, yours'}</Text>
          <Text style={styles.headline} accessibilityRole="header">MY TOP 10{'\n'}OF 2026</Text>
          <Text style={styles.lead}>Two films at a time. Tap the one you liked more. Films come back until your ten are in order.</Text>
          {friend && <Text style={styles.lead}>Then see how close you are to {called(friend)}. No peeking at their list yet.</Text>}
          {!!code && !friend && <Text style={styles.lead}>That link was cut short, so there’s no list to compare with. You can still make yours.</Text>}
        </View>
        <Button title="Start" onPress={() => setHistory([start(FILMS_2026, friend?.top)])} />
        <Text style={[type.small, { textAlign: 'center' }]}>
          {FILMS_2026.length} films, from Drishyam 3 to The Odyssey. No sign-up.
        </Text>
        <FromAriyoo />
      </ScrollView>
    )
  }

  if (game.phase === 'done') {
    return (
      <Finished
        game={game}
        own={own}
        filmOf={filmOf}
        friend={friend}
        name={name}
        signedIn={Boolean(user)}
        onName={setName}
        onMove={move}
        onAdd={(film) => {
          if (film.id < 0) setOwn((all) => [...all, film])
          move({ type: 'add', id: film.id })
        }}
        onAgain={() => {
          forgetGame()
          setOwn([])
          setHistory([])
        }}
        onLeave={leave}
        onJoin={() => router.replace(user ? '/(tabs)/home' : '/welcome')}
      />
    )
  }
  return <Playing game={game} filmOf={filmOf} canUndo={history.length > 1} onMove={move} onUndo={() => setHistory((all) => all.slice(0, -1))} onLeave={leave} />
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

function Playing({ game, filmOf, canUndo, onMove, onUndo, onLeave }: { game: Game; filmOf: Map<number, TicketFilm>; canUndo: boolean; onMove: (move: Move) => void; onUndo: () => void; onLeave: () => void }) {
  const insets = useSafeAreaInsets()
  const { width, height } = useScreenSize()
  const still = useStill()
  // The tapped film, for the moment its stamp shows. A ref too: a second quick tap must not count for the next pair.
  const [picked, setPicked] = useState<number | null>(null)
  const busy = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const pair = game.pair!
  const meeting = game.phase === 'meet'
  const places = settled(game)
  const size = Math.min(TOP, game.seen.length)
  const ticketHeight = Math.max(118, Math.min(190, (height - insets.top - insets.bottom - 330) / 2))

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
        <IconButton icon="arrow-undo" size={42} onPress={other(onUndo)} disabled={!canUndo} accessibilityLabel="Undo the last tap" />
        <Text style={styles.barText} accessibilityLiveRegion="polite">
          {meeting ? 'WHICH DID YOU LIKE MORE?' : 'THEY’RE BACK. WHICH ONE?'}
        </Text>
        <IconButton icon="close" size={42} onPress={onLeave} accessibilityLabel="Close" />
      </View>

      <ScrollView contentContainerStyle={styles.table} style={{ overflow: 'visible' }}>
        {pair.map((id, i) => {
          const film = filmOf.get(id)!
          const fate = picked === null ? null : picked === id ? ('picked' as const) : ('passed' as const)
          return (
            <View key={i}>
              {i === 1 && <Text style={styles.or}>or</Text>}
              <FilmTicket key={`${id}-${game.answers.length}`} film={film} width={width - 36} height={ticketHeight} fate={fate} still={still} from={i ? 'right' : 'left'} onPress={() => pick(id)} />
              {meeting && !game.seen.includes(id) ? (
                <Pressable onPress={other(() => onMove({ type: 'unseen', ids: [id] }))} accessibilityRole="button" accessibilityLabel={`Haven’t seen ${film.title}`} hitSlop={4} style={styles.unseen}>
                  <Text style={styles.unseenText}>haven’t seen it</Text>
                </Pressable>
              ) : (
                <View style={styles.unseen} />
              )}
            </View>
          )
        })}
      </ScrollView>

      {meeting ? (
        <View style={styles.links}>
          <Button title="Seen neither" variant="secondary" size="md" onPress={other(() => onMove({ type: 'unseen', ids: pair }))} style={styles.half} />
          {game.seen.length >= 2 && (
            // After a run of films they haven't seen, the way out is the bigger offer.
            <Button title="That’s all I’ve seen" variant={game.dry >= 6 ? 'primary' : 'secondary'} size="md" onPress={other(() => onMove({ type: 'enough' }))} style={styles.half} />
          )}
        </View>
      ) : (
        <Text style={styles.note}>{places.size === 0 ? 'sorting out your ten…' : `${places.size} of ${size} in their seats`}</Text>
      )}

      {/* The ten seats: each is taken once its film's place is certain. */}
      <View style={styles.seats} accessible accessibilityLabel={meeting ? `${game.seen.length} films so far` : `${places.size} of ${size} places settled`}>
        {Array.from({ length: TOP }, (_, i) => {
          const taken = places.has(i + 1)
          return (
            <View key={i} style={[styles.seat, taken && styles.seatTaken, !meeting && i >= size && { opacity: 0.25 }]}>
              <Text style={[styles.seatText, taken && { color: colors.onLime }]}>{i + 1}</Text>
            </View>
          )
        })}
      </View>
    </View>
  )
}

function Finished({ game, own, filmOf, friend, name, signedIn, onName, onMove, onAdd, onAgain, onLeave, onJoin }: {
  game: Game
  own: Own[]
  filmOf: Map<number, TicketFilm>
  friend: FriendList | null
  name: string
  signedIn: boolean
  onName: (name: string) => void
  onMove: (move: Move) => void
  onAdd: (film: Own) => void
  onAgain: () => void
  onLeave: () => void
  onJoin: () => void
}) {
  const insets = useSafeAreaInsets()
  const { width } = useScreenSize()
  const card = useRef<View>(null)
  const sharing = useRef(false)
  const [busy, setBusy] = useState(false)
  const [again, setAgain] = useState(false)
  const [missed, setMissed] = useState('')
  const [note, setNote] = useState('')
  const [moving, setMoving] = useState(false)
  const titles = game.top.map((id) => filmOf.get(id)!.title)
  const onBoard = game.top.map((id) => filmOf.get(id)!.short || filmOf.get(id)!.title)
  const who = cleanName(name)
  const link = `${WEB_URL}/top10/?with=${encodeList(game.top, who)}`
  const canLink = game.top.filter((id) => id > 0).length >= 2
  const text = `My top ${titles.length} of 2026. Number 1 is ${titles[0]}. Make yours and see how close we are: ${canLink ? link : `${WEB_URL}/top10/`}`
  // The card is drawn at its full size and only looks smaller on a narrow phone, so the picture stays sharp.
  const scale = Math.min(1, (width - 40) / BOARD_W)

  if (!titles.length) {
    return (
      <View style={[styles.screen, styles.empty]}>
        <Text style={styles.headline}>NOTHING YET</Text>
        <Text style={[styles.lead, { textAlign: 'center' }]}>You haven’t seen any of these. The year still has a week in it.</Text>
        <Button title="Start again" onPress={onAgain} style={{ alignSelf: 'stretch' }} />
        <Button title="Close" variant="ghost" onPress={onLeave} />
      </View>
    )
  }

  async function sharePicture() {
    if (sharing.current) return
    sharing.current = true
    setBusy(true)
    try {
      setAgain((await shareViewAsImage(card, { text, title: 'My top 10 of 2026' })) === 'again')
    } finally {
      sharing.current = false
      setBusy(false)
    }
  }

  function add() {
    const title = missed.replace(/\s+/g, ' ').trim()
    if (!title) return
    const same = (a: string) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
    const known = [...filmOf.values()].find((f) => same(f.title) === same(title))
    if (known && game.seen.includes(known.id)) {
      setNote(game.top.includes(known.id) ? `${known.title} is already on your list.` : `You ranked ${known.title}. It didn’t make the ten.`)
      return
    }
    onAdd(known ? { id: known.id, title: known.title } : { id: -(own.length + 1), title })
  }

  return (
    <FormScroll style={styles.screen} contentContainerStyle={[styles.done, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28 }]}>
      <IconButton icon="close" size={42} onPress={onLeave} accessibilityLabel="Close" style={{ alignSelf: 'flex-end' }} />
      {friend && <Against friend={friend} game={game} filmOf={filmOf} />}

      <View style={{ height: 640 * scale, width: BOARD_W * scale, alignSelf: 'center' }}>
        <View style={{ width: BOARD_W, height: 640, transform: [{ translateX: (-BOARD_W * (1 - scale)) / 2 }, { translateY: (-640 * (1 - scale)) / 2 }, { scale }] }}>
          <TopTenBoard ref={card} titles={onBoard} name={who} line={titles.length >= 4 ? LINES[game.top[0] % LINES.length] : 'small list, big opinions'} />
        </View>
      </View>

      <TextInput
        style={styles.input}
        value={name}
        onChangeText={onName}
        maxLength={NAME_LENGTH}
        placeholder="First name for the card (if you like)"
        placeholderTextColor={colors.faint}
        accessibilityLabel="First name for the card"
        autoCorrect={false}
      />
      {again && <Text style={styles.again} accessibilityRole="alert">Your picture is ready. Tap once more to share it.</Text>}
      <Button title="Share the picture" icon="image-outline" loading={busy} onPress={sharePicture} />
      <Button title="Dare a friend to beat it" icon="paper-plane-outline" variant="secondary" onPress={() => Share.share({ message: text }).catch(() => null)} />
      <Text style={[type.small, { textAlign: 'center' }]}>The link holds your ten and the name above. Your friend sees them after making their own.</Text>

      <View style={styles.panel}>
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
        {hasMore(game, FILMS_2026) && <Button title="Show me more films" variant="secondary" size="md" onPress={() => onMove({ type: 'more' })} />}
        <View style={styles.addRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={missed}
            onChangeText={(value) => {
              setMissed(value)
              setNote('')
            }}
            onSubmitEditing={add}
            maxLength={40}
            placeholder="A 2026 film we missed"
            placeholderTextColor={colors.faint}
            accessibilityLabel="A 2026 film we missed"
            returnKeyType="done"
          />
          <Button title="Add" size="md" onPress={add} disabled={!missed.trim()} />
        </View>
        {!!note && <Text style={type.small} accessibilityRole="alert">{note}</Text>}
      </View>

      <Button title={signedIn ? 'Back to TwoTickets' : 'Find people with your taste'} variant="secondary" icon="arrow-forward" onPress={onJoin} />
      <Button title="Start again" variant="ghost" onPress={onAgain} />
      <FromAriyoo />
    </FormScroll>
  )
}

// Your ten next to the friend's, once yours is done.
function Against({ friend, game, filmOf }: { friend: FriendList; game: Game; filmOf: Map<number, TicketFilm> }) {
  const result = compareLists(friend.top, game.top, game.seen)
  const title = (id: number) => filmOf.get(id)?.title || ''
  const them = called(friend)
  return (
    <View style={styles.panel}>
      <Text style={styles.scribble}>you and {them}</Text>
      {result.percent === null ? (
        <Text style={styles.lead}>You haven’t seen any of their ten yet.</Text>
      ) : (
        <>
          <Text style={styles.percent}>{result.percent}%</Text>
          <Text style={styles.lead}>{closeness(result.percent)}</Text>
        </>
      )}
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
      {result.snubbed !== null && <Text style={type.body}>Ask {them} about {title(result.snubbed)}. It’s their number {friend.top.indexOf(result.snubbed) + 1}, and you left it out.</Text>}
      {result.unseen.length > 0 && <Text style={type.body}>Watch next: {title(result.unseen[0])}, their number {friend.top.indexOf(result.unseen[0]) + 1}.</Text>}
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
  unseen: { alignSelf: 'flex-end', height: 40, justifyContent: 'center', paddingHorizontal: 8 },
  unseenText: { fontFamily: hand, fontSize: 27, lineHeight: 29, color: colors.soft, textDecorationLine: 'underline' },
  links: { flexDirection: 'row', gap: 10, height: 50, marginBottom: 12 },
  half: { flex: 1, paddingHorizontal: 8 },
  note: { fontFamily: hand, fontSize: 28, lineHeight: 50, height: 50, marginBottom: 12, color: colors.soft, textAlign: 'center' },
  seats: { flexDirection: 'row', gap: 5 },
  seat: { flex: 1, height: 30, borderTopLeftRadius: 9, borderTopRightRadius: 8, borderBottomLeftRadius: 3, borderBottomRightRadius: 4, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  seatTaken: { backgroundColor: colors.lime, borderColor: colors.lime },
  seatText: { fontFamily: print, fontSize: 13, color: colors.faint },
  done: { paddingHorizontal: 20, gap: 14 },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  input: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.sm, color: colors.text, paddingHorizontal: 16, paddingVertical: 13, fontSize: 16, minWidth: 0 },
  again: { ...type.body, color: colors.text, textAlign: 'center' },
  panel: { backgroundColor: colors.card, borderRadius: radii.sm, padding: 18, gap: 12, borderWidth: 1, borderColor: colors.border },
  panelTitle: { fontFamily: print, fontSize: 16, letterSpacing: 0.8, color: colors.text },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  moveRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 42 },
  moveNumber: { width: 22, fontFamily: print, fontSize: 16, color: colors.muted },
  moveTitle: { flex: 1, fontFamily: print, fontSize: 16, color: colors.text },
  percent: { fontFamily: board, fontSize: 76, lineHeight: 90, color: colors.lime },
  sideRow: { flexDirection: 'row', gap: 12 },
  side: { flex: 1, fontFamily: print, fontSize: 14, lineHeight: 20, color: colors.muted },
  sideHead: { color: colors.text, letterSpacing: 1 },
  sideBoth: { color: colors.peach }
})
