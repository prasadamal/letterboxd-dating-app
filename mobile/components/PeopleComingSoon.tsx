import { Share, StyleSheet, Text } from 'react-native'
import { usePlatform } from '../lib/platform'
import { WEB_URL } from '../lib/profileOptions'
import { fonts, radii, type } from '../lib/theme'
import { Button, Card } from './ui'

// Meeting new people (friends who share your taste and, for those who want them, dates) hasn't opened
// yet. One message everywhere: it's coming soon. No country progress or gender counts: they made the app
// read as a dating app waiting to launch, when films and friends work today.
// People is for anywhere. Only if the server names a list of countries does it say where it starts.
export function PeopleComingSoon({ compact = false, code }: { compact?: boolean; code?: string | null }) {
  const { platform } = usePlatform()
  const where = platform?.datingCountries?.join(', ') || ''
  const outside = platform?.inDatingCountry === false && Boolean(where)
  const invite = () =>
    Share.share({
      message: `Join me on TwoTickets: swipe films and see how our taste matches 🎬${code ? ` My code: ${code}` : ''} ${WEB_URL}`
    }).catch(() => null)
  return (
    <Card style={[styles.card, compact && styles.compact]}>
      {!compact && <Text style={styles.emoji}>🎟️</Text>}
      <Text style={styles.soon}>{outside ? `COMING SOON · STARTING IN ${where.toUpperCase()}` : 'COMING SOON'}</Text>
      <Text style={compact ? type.h3 : type.h2}>Meet people who love the same films</Text>
      <Text style={compact ? type.small : type.body}>
        {outside
          ? `People is starting in ${where}. Films, your taste match and film friends work wherever you are, and we'll bring People to you next.`
          : 'Soon you can meet people with your taste, chat with them in the app and, if you choose, find someone special. Every film you rate now makes those first introductions better.'}
      </Text>
      <Button title="Invite friends" icon="paper-plane-outline" variant={compact ? 'secondary' : undefined} size={compact ? 'md' : undefined} onPress={invite} />
    </Card>
  )
}

const styles = StyleSheet.create({
  card: { alignItems: 'flex-start', gap: 10, padding: 20, borderRadius: radii.xl },
  compact: { padding: 16, borderRadius: radii.lg },
  emoji: { fontSize: 44 },
  soon: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2, color: '#AC9BEE' }
})
