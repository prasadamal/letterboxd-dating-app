import Ionicons from '@expo/vector-icons/Ionicons'
import { useFonts } from 'expo-font'
import { forwardRef, useRef, useState } from 'react'
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native'
import { loadDiaryWithRatings } from '../lib/diary'
import { diaryRows } from '../lib/diaryFormat'
import { monthStory, monthStoryText, monthToShow, type MonthBest, type MonthStory } from '../lib/monthFilms'
import { WEB_URL } from '../lib/profileOptions'
import { colors, type } from '../lib/theme'
import { ShareCardSheet } from './StoryCards'
import { board, boardSize, hand, ink, paper, plum, print, red, ticketSize, topTenFonts } from './topTen/look'
import { Perforation } from './topTen/Perforation'
import { Button, Card, DrawnText } from './ui'

// "My month in films": one picture of a month for a status or a story, in the look of the Top 10 tickets. It says which days had a
// film, how many there were and the film of the month: no name, no photo, no link to the member.
const W = 300
const H = 533
const WIDE = W - 2 * 19
const GAP = 4
const CALENDAR_H = 186
const PAPERS = ['#F4D27A', '#A9D0BE', '#F3B49F', '#D8C4EA']

function Address() {
  return (
    <View style={styles.address}>
      <Image source={require('../assets/brand-mark.png')} style={styles.mark} />
      <DrawnText style={styles.addressText}>{WEB_URL.replace(/^https?:\/\//, '')}</DrawnText>
    </View>
  )
}

function Calendar({ story }: { story: MonthStory }) {
  const rows = Math.ceil((story.blanks + story.days.length) / 7)
  const height = Math.floor((CALENDAR_H - GAP * (rows - 1)) / rows)
  const width = (WIDE - GAP * 6) / 7
  const places = [...Array.from({ length: story.blanks }, () => null), ...story.days]
  return (
    <View style={{ gap: GAP, height: CALENDAR_H }}>
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} style={{ flexDirection: 'row', gap: GAP }}>
          {places.slice(row * 7, row * 7 + 7).map((place, i) => (
            <View key={i} style={[styles.day, { width, height }, place?.on ? { backgroundColor: ink, borderRadius: height / 2 } : place && !place.ahead ? styles.dayOff : null]}>
              {place && <DrawnText style={[styles.dayText, place.on && { color: colors.text }, place.ahead && { opacity: 0.45 }]}>{place.day}</DrawnText>}
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

function BigNumber({ value, word }: { value: number; word: string }) {
  return (
    <View style={styles.numberRow}>
      <DrawnText style={styles.number}>{value}</DrawnText>
      <DrawnText style={styles.numberWord}>{value === 1 ? word : `${word}S`}</DrawnText>
    </View>
  )
}

/** The film of the month as a ticket; a month nobody loved a film in says so. */
function BestTicket({ best }: { best: MonthBest | undefined }) {
  const title = (best?.title || 'Still looking for the one').toUpperCase()
  const size = ticketSize(title, WIDE - 46 - 26, 56, 36, 12)
  return (
    <View style={styles.best}>
      <View style={styles.bestText}>
        <DrawnText style={styles.small}>FILM OF THE MONTH</DrawnText>
        <DrawnText style={[styles.bestTitle, { fontSize: size, lineHeight: Math.round(size * 1.14) }]} numberOfLines={3}>{title}</DrawnText>
        <DrawnText style={styles.when} numberOfLines={1}>{best?.when || 'there is always next month'}</DrawnText>
      </View>
      <Perforation height={96} />
      <View style={styles.stub}>
        <View style={styles.turned}><DrawnText style={styles.stubText}>{best?.stub || 'NOT YET'}</DrawnText></View>
      </View>
      <View style={[styles.hole, { top: -8 }]} />
      <View style={[styles.hole, { bottom: -8 }]} />
    </View>
  )
}

export const MonthStoryCard = forwardRef<View, { story: MonthStory; best: MonthBest | undefined }>(function MonthStoryCard({ story, best }, ref) {
  const name = story.name.toUpperCase()
  const dark = Boolean(story.few)
  const light = { color: dark ? paper : ink }
  return (
    <View ref={ref} collapsable={false} testID="month-picture" style={[styles.card, { backgroundColor: dark ? plum : colors.lime }]}>
      <DrawnText style={[styles.name, light, { fontSize: boardSize(name, WIDE + 12, 51) }]} numberOfLines={1}>{name}</DrawnText>
      <DrawnText style={[styles.line, light, story.line.length > 20 && { fontSize: 26 }]} numberOfLines={1}>{story.line}</DrawnText>
      {story.few ? (
        <>
          <View style={styles.few}>
            {story.few.map((film, i) => {
              const title = film.title.toUpperCase()
              const size = ticketSize(title, 178, 52, 26, 12)
              return (
                <View key={i} style={[styles.fewTicket, { backgroundColor: PAPERS[i], marginLeft: [0, 11, 3, 13][i], transform: [{ rotate: `${[-1.6, 1.2, -0.8, 1.5][i]}deg` }] }]}>
                  <DrawnText style={[styles.fewTitle, { fontSize: size, lineHeight: Math.round(size * 1.14) }]} numberOfLines={3}>{title}</DrawnText>
                  <Perforation height={44} />
                  <View style={styles.heart}>{film.loved && <Ionicons name="heart" size={22} color={red} />}</View>
                </View>
              )
            })}
          </View>
          <DrawnText style={styles.fewCount}>{story.loved ? `${story.loved} OUT OF ${story.films} LOVED` : 'NO LOVE THIS TIME'}</DrawnText>
        </>
      ) : (
        <>
          <View style={{ marginTop: 10 }}><Calendar story={story} /></View>
          <View style={styles.numbers}>
            <BigNumber value={story.films} word="FILM" />
            <BigNumber value={story.daysOn} word="DAY" />
          </View>
          <BestTicket best={best} />
        </>
      )}
      <Address />
    </View>
  )
})

/** The picture of a month with Share under it, and another film of the month at a tap. Shown while there is a `story`. */
export function MonthSheet({ story, onClose }: { story: MonthStory; onClose: () => void }) {
  // The picture's own letters. In a browser they may still be on their way; phones have them from the start.
  const [ready, failed] = useFonts(topTenFonts)
  const [at, setAt] = useState(0)
  const best = story.few ? story.best[0] : story.best[at % Math.max(1, story.best.length)]
  return (
    <ShareCardSheet
      visible={Boolean(ready || failed)}
      onClose={onClose}
      title={`Share your ${story.name} in films`}
      text={monthStoryText(story, best, WEB_URL)}
      about={`${story.key} ${best?.id}`}
      renderCard={(ref) => <MonthStoryCard ref={ref} story={story} best={best} />}
    >
      {!story.few && story.best.length > 1 && <Button title="Another film of the month" icon="refresh" variant="ghost" size="md" onPress={() => setAt(at + 1)} />}
    </ShareCardSheet>
  )
}

/** On You: this month (or, in its first week, the last one) as a picture. The films are only asked for at the tap. */
export function MonthCard({ owner, picks }: { owner: string; picks: number[] }) {
  const [story, setStory] = useState<MonthStory | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'error' | 'empty'>('idle')
  const loading = useRef(false)

  async function open() {
    if (loading.current) return
    loading.current = true
    setState('loading')
    try {
      const { entries, rated } = await loadDiaryWithRatings(owner)
      const [rows, today] = [diaryRows(entries, rated), new Date()]
      const key = monthToShow(rows, today)
      const next = key && monthStory(rows, key, today, picks)
      setState(next ? 'idle' : 'empty')
      if (next) setStory(next)
    } catch {
      setState('error')
    } finally {
      loading.current = false
    }
  }

  return (
    <>
      <Card onPress={open} style={styles.row}>
        <Ionicons name="calendar" size={22} color={colors.lime} />
        <View style={{ flex: 1 }}>
          <Text style={type.h3}>My month in films</Text>
          <Text style={type.small} accessibilityLiveRegion="polite">
            {state === 'error'
              ? 'Could not load your films. Tap to try again.'
              : state === 'empty'
                ? 'No films yet. Rate today’s ten, then come back.'
                : 'Your days and your film of the month, as a picture to share'}
          </Text>
        </View>
        {state === 'loading' ? <ActivityIndicator color={colors.lime} accessibilityLabel="Loading your films" /> : <Ionicons name="share-social" size={20} color={colors.muted} />}
      </Card>
      {story && <MonthSheet story={story} onClose={() => setStory(null)} />}
    </>
  )
}

const styles = StyleSheet.create({
  card: { width: W, height: H, paddingHorizontal: 19, paddingTop: 16, overflow: 'hidden' },
  name: { fontFamily: board, lineHeight: 56, letterSpacing: -0.4 },
  // The letters reach far up: a line as low as they look cuts the top of an f.
  line: { fontFamily: hand, fontSize: 32, lineHeight: 40, marginTop: -5, marginBottom: -5 },
  day: { alignItems: 'center', justifyContent: 'center' },
  dayOff: { backgroundColor: 'rgba(255,255,255,0.32)', borderRadius: 5 },
  dayText: { fontFamily: board, fontSize: 13, lineHeight: 18, color: ink },
  numbers: { flexDirection: 'row', gap: 20, marginTop: 6 },
  numberRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 5 },
  number: { fontFamily: board, fontSize: 37, lineHeight: 46, color: ink },
  numberWord: { fontFamily: board, fontSize: 15, lineHeight: 20, marginBottom: 7, color: ink },
  best: { width: WIDE, height: 116, marginTop: 8, flexDirection: 'row', alignItems: 'center', backgroundColor: '#F4D27A', borderTopLeftRadius: 6, borderTopRightRadius: 4, borderBottomRightRadius: 7, borderBottomLeftRadius: 3, overflow: 'hidden', transform: [{ rotate: '-1.4deg' }] },
  bestText: { flex: 1, alignSelf: 'stretch', paddingLeft: 15, paddingRight: 9, paddingTop: 9, paddingBottom: 7, justifyContent: 'space-between' },
  small: { fontFamily: print, fontSize: 11.5, lineHeight: 16, letterSpacing: 1, color: '#4A3F33' },
  bestTitle: { fontFamily: board, color: ink },
  when: { fontFamily: hand, fontSize: 24, lineHeight: 30, marginTop: -4, marginBottom: -3, color: '#23346E' },
  stub: { width: 44, alignItems: 'center', justifyContent: 'center' },
  turned: { width: 100, alignItems: 'center', transform: [{ rotate: '90deg' }] },
  stubText: { fontFamily: print, fontSize: 12, lineHeight: 18, letterSpacing: 1.8, color: ink },
  hole: { position: 'absolute', right: 37, width: 16, height: 16, borderRadius: 8, backgroundColor: colors.lime },
  few: { marginTop: 24, gap: 11 },
  fewTicket: { width: 247, height: 64, flexDirection: 'row', alignItems: 'center', borderTopLeftRadius: 5, borderTopRightRadius: 3, borderBottomRightRadius: 6, borderBottomLeftRadius: 2 },
  fewTitle: { flex: 1, paddingLeft: 15, paddingRight: 8, fontFamily: board, color: ink },
  heart: { width: 44, alignItems: 'center' },
  fewCount: { position: 'absolute', left: 19, bottom: 56, fontFamily: board, fontSize: 16, lineHeight: 22, color: '#FF8A73' },
  address: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: ink },
  mark: { width: 22, height: 20 },
  addressText: { fontFamily: print, fontSize: 13.5, letterSpacing: 0.3, color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 }
})
