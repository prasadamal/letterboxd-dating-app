import { Ionicons } from '@expo/vector-icons'
import { useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ThreeCompareView } from '../components/ThreeCompareView'
import { Button, Card, Poster, SectionTitle } from '../components/ui'
import { apiFetch } from '../lib/api'
import { haptic } from '../lib/haptics'
import { useScreenSize } from '../lib/screenSize'
import type { Answer } from '../lib/threeCompare'
import { colors, fonts, radii, type } from '../lib/theme'

type PickFilm = { id: number; title: string; year?: number; genres?: string[]; origin_language?: string; poster_url?: string | null; answer: Answer }
type Made = { code: string; url: string; shareText: string; films: PickFilm[] }
type Mine = {
  code: string
  url: string
  ended: boolean
  shareText: string
  films: PickFilm[]
  mine: Record<number, Answer>
  responses: { id: string; name: string; answers: Record<number, Answer>; at: string }[]
}

const whatsappLink = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`

// Three-film friend challenge: pick three films you've rated, send the link (WhatsApp first), and see each
// friend's answers beside yours. Friends need no app or account; only these three answers are shared.
export default function FriendChallengeScreen() {
  const insets = useSafeAreaInsets()
  const { width } = useScreenSize()
  const [films, setFilms] = useState<PickFilm[] | null>(null)
  const [mine, setMine] = useState<Mine[]>([])
  const [picked, setPicked] = useState<number[]>([])
  const [made, setMade] = useState<Made | null>(null)
  const [error, setError] = useState('')
  const [making, setMaking] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  // React state alone doesn't stop a second tap in the same moment from making a second link.
  const creating = useRef(false)

  const load = useCallback(async () => {
    setError('')
    try {
      const [options, list] = await Promise.all([
        apiFetch<{ films: PickFilm[] }>('/challenges/three/films'),
        apiFetch<{ challenges: Mine[] }>('/challenges/three').catch(() => ({ challenges: [] as Mine[] }))
      ])
      setFilms(options.films)
      setMine(list.challenges)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your films')
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load])
  )

  function toggle(id: number) {
    haptic.tap()
    setMade(null)
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : list.length < 3 ? [...list, id] : list))
  }

  async function make(): Promise<Made | null> {
    if (made) return made
    if (picked.length !== 3 || creating.current) return null
    creating.current = true
    setMaking(true)
    setError('')
    try {
      const data = await apiFetch<{ challenge: Made }>('/challenges/three', { method: 'POST', body: JSON.stringify({ movieIds: picked }) })
      setMade(data.challenge)
      load().catch(() => null)
      return data.challenge
    } catch (err) {
      // The picks stay on screen so trying again is one tap.
      setError(err instanceof Error ? err.message : 'Could not make the link. Try again.')
      return null
    } finally {
      creating.current = false
      setMaking(false)
    }
  }

  async function shareWhatsApp() {
    const challenge = await make()
    if (challenge) Linking.openURL(whatsappLink(challenge.shareText)).catch(() => Share.share({ message: challenge.shareText }).catch(() => null))
  }

  async function shareOther() {
    const challenge = await make()
    if (challenge) Share.share({ message: challenge.shareText }).catch(() => null)
  }

  const tile = Math.floor((Math.min(width, 560) - 40 - 16) / 3)

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 32 }]}>
      <View style={{ gap: 6 }}>
        <Text style={type.h2}>Pick three films</Text>
        <Text style={type.body}>
          From films you’ve already rated. Your friend opens the link in any browser, picks one answer for each, and you both see the answers side by side. No app or account needed.
        </Text>
      </View>

      {films === null && !error && <ActivityIndicator color={colors.lime} />}
      {!!error && (
        <Card>
          <Text style={type.small}>{error}</Text>
          <Button title="Retry" variant="secondary" icon="refresh" size="md" onPress={load} />
        </Card>
      )}

      {films && films.length < 3 && (
        <Card>
          <Text style={type.h3}>Rate a few films first</Text>
          <Text style={type.small}>You need three films you’ve seen and rated. Today’s ten are a quick way to get there.</Text>
        </Card>
      )}

      {films && films.length >= 3 && (
        <>
          <Text style={type.small} accessibilityLiveRegion="polite">
            {picked.length} of 3 picked
          </Text>
          <View style={styles.grid}>
            {films.map((film) => {
              const at = picked.indexOf(film.id)
              return (
                <Pressable
                  key={film.id}
                  onPress={() => toggle(film.id)}
                  style={[styles.tile, { width: tile }, at > -1 && styles.tileOn]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: at > -1, disabled: at === -1 && picked.length === 3 }}
                  accessibilityLabel={film.title}
                >
                  <Poster film={film} width={tile - 6} />
                  {at > -1 && (
                    <View style={styles.check}>
                      <Text style={styles.checkText}>{at + 1}</Text>
                    </View>
                  )}
                </Pressable>
              )
            })}
          </View>
          <Text style={type.small}>Only your reactions to these three are shared. No public profile is made.</Text>
          <Button title="Share on WhatsApp" icon="logo-whatsapp" onPress={shareWhatsApp} loading={making} disabled={picked.length !== 3} />
          <Button title="More ways to share" variant="secondary" icon="share-outline" onPress={shareOther} disabled={picked.length !== 3 || making} />
          {made && (
            <Text style={type.small} selectable>
              Link ready: {made.url}
            </Text>
          )}
        </>
      )}

      {mine.length > 0 && (
        <>
          <SectionTitle title="Your challenges" subtitle="Tap a name to see their answers beside yours." />
          {mine.map((c) => (
            <Card key={c.code} style={{ gap: 10 }}>
              <Text style={styles.titles} numberOfLines={2}>
                {c.films.map((f) => f.title).join(' · ')}
              </Text>
              <Text style={type.small}>
                {c.responses.length ? `${c.responses.length} answered` : 'No answers yet'}
                {c.ended ? ' · link ended' : ''}
              </Text>
              {c.responses.map((r) => (
                <View key={r.id} style={{ gap: 8 }}>
                  <Pressable
                    onPress={() => setOpen((cur) => (cur === r.id ? null : r.id))}
                    style={styles.person}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open === r.id }}
                  >
                    <Text style={styles.personName}>{r.name}</Text>
                    <Ionicons name={open === r.id ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
                  </Pressable>
                  {open === r.id && <ThreeCompareView films={c.films} a={c.mine} b={r.answers} aName="You" bName={r.name} />}
                </View>
              ))}
              {!c.ended && (
                <Button
                  title="Send again"
                  variant="secondary"
                  size="md"
                  icon="logo-whatsapp"
                  onPress={() => Linking.openURL(whatsappLink(c.shareText)).catch(() => Share.share({ message: c.shareText }).catch(() => null))}
                />
              )}
            </Card>
          ))}
        </>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 20, paddingTop: 16, gap: 14, maxWidth: 560, width: '100%', alignSelf: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { borderRadius: radii.md, borderWidth: 3, borderColor: 'transparent', padding: 0, alignItems: 'center' },
  tileOn: { borderColor: colors.lime },
  check: { position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  checkText: { fontFamily: fonts.bold, color: colors.onLime, fontSize: 14 },
  titles: { fontFamily: fonts.semi, color: colors.text, fontSize: 15 },
  person: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  personName: { fontFamily: fonts.bold, color: colors.text, fontSize: 15 }
})
