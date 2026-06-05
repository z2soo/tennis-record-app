import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  FlatList,
  SafeAreaView,
} from 'react-native';

type Match = {
  id: string;
  opponent: string;
  myScore: string;
  opponentScore: string;
  date: string;
};

export default function App() {
  const [opponent, setOpponent] = useState('');
  const [myScore, setMyScore] = useState('');
  const [opponentScore, setOpponentScore] = useState('');
  const [matches, setMatches] = useState<Match[]>([]);

  function addMatch() {
    if (!opponent || !myScore || !opponentScore) return;
    const newMatch: Match = {
      id: Date.now().toString(),
      opponent,
      myScore,
      opponentScore,
      date: new Date().toLocaleDateString('ko-KR'),
    };
    setMatches([newMatch, ...matches]);
    setOpponent('');
    setMyScore('');
    setOpponentScore('');
  }

  function resultLabel(m: Match) {
    const my = parseInt(m.myScore);
    const opp = parseInt(m.opponentScore);
    if (my > opp) return '승';
    if (my < opp) return '패';
    return '무';
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="auto" />
      <Text style={styles.title}>🎾 테니스 기록</Text>

      <View style={styles.form}>
        <TextInput
          style={styles.input}
          placeholder="상대 선수 이름"
          value={opponent}
          onChangeText={setOpponent}
        />
        <View style={styles.scoreRow}>
          <TextInput
            style={[styles.input, styles.scoreInput]}
            placeholder="내 점수"
            value={myScore}
            onChangeText={setMyScore}
            keyboardType="numeric"
          />
          <Text style={styles.vs}>vs</Text>
          <TextInput
            style={[styles.input, styles.scoreInput]}
            placeholder="상대 점수"
            value={opponentScore}
            onChangeText={setOpponentScore}
            keyboardType="numeric"
          />
        </View>
        <TouchableOpacity style={styles.button} onPress={addMatch}>
          <Text style={styles.buttonText}>기록 추가</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={matches}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.matchCard}>
            <Text style={styles.matchDate}>{item.date}</Text>
            <Text style={styles.matchInfo}>
              vs {item.opponent}　{item.myScore} : {item.opponentScore}
            </Text>
            <Text
              style={[
                styles.result,
                resultLabel(item) === '승' ? styles.win : styles.lose,
              ]}
            >
              {resultLabel(item)}
            </Text>
          </View>
        )}
        ListEmptyComponent={
          <Text style={styles.empty}>아직 기록된 경기가 없어요</Text>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  title: { fontSize: 24, fontWeight: 'bold', textAlign: 'center', marginVertical: 20 },
  form: { backgroundColor: '#fff', margin: 16, padding: 16, borderRadius: 12 },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
    fontSize: 16,
  },
  scoreRow: { flexDirection: 'row', alignItems: 'center' },
  scoreInput: { flex: 1 },
  vs: { marginHorizontal: 10, fontSize: 16, color: '#888' },
  button: {
    backgroundColor: '#2e7d32',
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
  },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  matchCard: {
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 14,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  matchDate: { color: '#888', fontSize: 12 },
  matchInfo: { fontSize: 15, flex: 1, marginHorizontal: 10 },
  result: { fontWeight: 'bold', fontSize: 18 },
  win: { color: '#2e7d32' },
  lose: { color: '#c62828' },
  empty: { textAlign: 'center', color: '#aaa', marginTop: 40, fontSize: 15 },
});
