import { router, useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { loadDiary } from '../lib/diary'
import { perfectFilms, type DiaryFilm } from '../lib/diaryFormat'
import { colors, fonts } from '../lib/theme'
import { Card, Poster, SectionTitle } from './ui'

// Perfect 5/5 on You: every film you gave five stars in your diary, beside your top four. Only you see it.
export function PerfectShelf({ owner }: { owner: string }) {
  const [films, setFilms] = useState<DiaryFilm[] | null>(null)
  const request = useRef(0)

  useFocusEffect(
    useCallback(() => {
      const id = ++request.current
      loadDiary(owner)
        .then((entries) => {
          if (id === request.current) setFilms(perfectFilms(entries))
        })
        .catch(() => null)
    }, [owner])
  )

  // Until the diary has loaded once, nothing: a shelf that pops in empty and then fills looks broken.
  if (films === null) return null
  return (
    <>
      <SectionTitle title={films.length ? `Perfect 5/5 · ${films.length}` : 'Perfect 5/5'} action={films.length ? 'Diary' : undefined} onAction={() => router.push('/diary')} />
      {films.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
          {films.map((film) => (
            <View key={film.id} style={styles.item} accessible accessibilityLabel={`${film.title}, five stars`}>
              <Poster film={film} width={84} height={120} variant="thumb" />
              <Text style={styles.stars}>★★★★★</Text>
              <Text style={styles.title} numberOfLines={2}>
                {film.title}
              </Text>
            </View>
          ))}
        </ScrollView>
      ) : (
        <Card onPress={() => router.push('/(tabs)/taste')}>
          <Text style={styles.empty}>
            Films you give five stars land here. Tap “Make it 5/5” after Liked it in Explore, or give five stars in your diary.
          </Text>
        </Card>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  shelf: { gap: 10, paddingRight: 4 },
  item: { width: 84, gap: 4 },
  stars: { color: colors.gold, fontSize: 11, letterSpacing: 1 },
  title: { fontFamily: fonts.semi, color: colors.soft, fontSize: 12, lineHeight: 15 },
  empty: { color: colors.muted, fontSize: 14, lineHeight: 20 }
})
