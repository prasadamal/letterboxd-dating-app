import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FilmListPicture } from '../../components/FilmListPicture'
import { FilmWall } from '../../components/FilmWall'
import { ReportSheet } from '../../components/ReportSheet'
import { ShareCardSheet } from '../../components/StoryCards'
import { Button, Card, FromAriyoo, IconButton } from '../../components/ui'
import { apiFetch } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { filmsCount, justOutLines, listShareText, takeOver, type FilmList } from '../../lib/filmLists'
import { linkIsBad } from '../../lib/linkError'
import { useScreenSize } from '../../lib/screenSize'
import { colors, type } from '../../lib/theme'
import { SLOW_HINT, useSlowHint } from '../../lib/useSlowHint'

const EDGE = 18

// One film list: one's own, a friend's, or one opened from its link (ariyoo.app/twotickets/list/?code=<code>), for which no
// account is needed. Only the owner has something to do here; everyone else looks.
export default function FilmListScreen() {
  const { code: rawCode } = useLocalSearchParams<{ code: string }>()
  const code = String(rawCode || '')
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width } = useScreenSize()
  const { user } = useAuth()
  const [asked, setAsked] = useState<{ code: string; list: FilmList } | null>(null)
  // Why the list isn't on screen: there is none, or it couldn't be loaded (then it can be tried again).
  const [problem, setProblem] = useState<'link' | 'connection' | null>(null)
  const [sharing, setSharing] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [reported, setReported] = useState(false)
  const [linkError, setLinkError] = useState('')
  // A page that goes from one list to another never shows the first one's films under the second one's address.
  const list = asked?.code === code ? asked.list : null
  const slow = useSlowHint(!list && !problem)

  const load = useCallback(() => {
    let live = true
    const show = (shown: FilmList) => {
      setAsked({ code, list: shown })
      setProblem(null)
      if (typeof document !== 'undefined') document.title = `${shown.title} · TwoTickets`
    }
    // Its owner has just saved it: the server's answer to that is the list as it is now.
    const saved = takeOver(code)
    if (saved) return show(saved)
    apiFetch<{ list: FilmList }>(`/lists/${encodeURIComponent(code)}`)
      .then((data) => live && show(data.list))
      .catch((err) => {
        if (!live) return
        // Deleted, or its owner left: it goes from the screen too. Without a connection, what is there stays.
        if (linkIsBad(err)) setAsked(null)
        setProblem(linkIsBad(err) ? 'link' : 'connection')
      })
    return () => {
      live = false
    }
  }, [code])
  // Again when somebody comes back to it.
  useFocusEffect(load)

  const home = () => router.replace(user ? '/(tabs)/dating' : '/welcome')
  const back = () => (router.canGoBack() ? router.back() : home())
  const wide = Math.min(width, 560) - 2 * EDGE

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.body, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}>
      {user ? <IconButton icon="arrow-back" size={42} accessibilityLabel="Back" onPress={back} style={{ alignSelf: 'flex-start' }} /> : <Text style={styles.brand}>TwoTickets</Text>}
      {!list && !problem && (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.lime} />
          <Text style={type.small}>{slow ? SLOW_HINT : 'Loading the list…'}</Text>
        </View>
      )}
      {!list && problem && (
        <View style={styles.problem}>
          <Text style={type.h2}>{problem === 'link' ? 'This list isn’t there any more.' : 'Couldn’t load the list.'}</Text>
          <Text style={type.body}>{problem === 'link' ? 'It was taken down, or the link is mistyped.' : 'Check your connection and try again.'}</Text>
          {problem === 'connection' && (
            <Button
              title="Try again"
              icon="refresh"
              onPress={() => {
                setProblem(null)
                load()
              }}
            />
          )}
          <Button title="Open TwoTickets" variant={problem === 'link' ? 'primary' : 'secondary'} onPress={home} />
        </View>
      )}
      {list && (
        <>
          {justOutLines(list.films).map((news) => (
            <Card key={news.id} style={styles.news}>
              <Text style={type.h3}>{news.title}</Text>
              <Text style={[type.small, { color: '#FFD0C0' }]}>{news.line}</Text>
            </Card>
          ))}
          <View style={{ gap: 4 }}>
            <Text style={type.h1} accessibilityRole="header">{list.title}</Text>
            <Text style={type.small}>By {list.mine ? 'you' : list.by} · {filmsCount(list.films.length)}</Text>
          </View>
          {list.mine && (
            <View style={styles.who}>
              <Ionicons name="link" size={16} color={colors.muted} />
              <Text style={[type.small, { flex: 1 }]}>Your film friends, and anyone you send the link to.</Text>
            </View>
          )}
          <FilmWall films={list.films} width={wide} />
          {list.mine ? (
            <View style={{ gap: 10 }}>
              <Button title="Share as a picture" icon="share-social" onPress={() => setSharing(true)} />
              <Button
                title="Send the link"
                icon="link"
                variant="secondary"
                onPress={() => {
                  setLinkError('')
                  Share.share({ message: listShareText(list) }).catch(() => setLinkError(`Couldn’t open sharing. Your link: ${list.url}`))
                }}
              />
              {linkError ? <Text style={styles.error} selectable>{linkError}</Text> : null}
              <Button title="Change the list" icon="create-outline" variant="ghost" onPress={() => router.push({ pathname: '/film-list', params: { code } })} />
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {!user && <Button title="Open TwoTickets" variant="secondary" onPress={home} />}
              {list.ownerId && !reported && <Button title="Report this list" icon="flag-outline" variant="ghost" size="sm" onPress={() => setReporting(true)} />}
              {reported && <Text style={[type.small, { textAlign: 'center' }]} accessibilityRole="alert">Thanks for reporting. We’ll look at it.</Text>}
            </View>
          )}
          {!user && <FromAriyoo />}
          <ShareCardSheet visible={sharing} onClose={() => setSharing(false)} title={`Share “${list.title}”`} text={listShareText(list)} about={list.code} renderCard={(ref) => <FilmListPicture ref={ref} list={list} />} />
          {list.ownerId && (
            <ReportSheet
              visible={reporting}
              userId={list.ownerId}
              userName={list.by}
              onClose={() => setReporting(false)}
              onReported={(blocked) => {
                setReporting(false)
                // Somebody who was blocked is gone from here at once.
                if (blocked) back()
                else setReported(true)
              }}
            />
          )}
        </>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: EDGE, gap: 18, width: '100%', maxWidth: 560, alignSelf: 'center' },
  brand: { ...type.h3, color: colors.lime },
  loading: { alignItems: 'center', gap: 12, paddingVertical: 60 },
  problem: { gap: 12, paddingVertical: 24 },
  news: { backgroundColor: '#8E1B2C', borderColor: '#8E1B2C', gap: 4 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: -8 },
  error: { color: colors.red, fontSize: 14, textAlign: 'center' }
})
