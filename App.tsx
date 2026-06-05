import { StatusBar } from 'expo-status-bar';
import { useState, useRef, useEffect } from 'react';
import {
  StyleSheet, Text, View, TextInput, TouchableOpacity,
  FlatList, SafeAreaView, ScrollView, Modal, ActivityIndicator, Image,
  PanResponder, Animated,
} from 'react-native';

// ── API 키 설정 ────────────────────────────────────────
// 카카오 개발자 콘솔 (https://developers.kakao.com) → 내 애플리케이션 → REST API 키
const KAKAO_REST_KEY = process.env.EXPO_PUBLIC_KAKAO_REST_KEY ?? '';
// Google Cloud Console (https://console.cloud.google.com) → Places API 키
const GOOGLE_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_API_KEY ?? '';

// ── 장소 검색 타입 ─────────────────────────────────────
type PlaceResult = { name: string; address: string };
type LocationRegion = '국내' | '국외' | '직접입력';

// ── 타입 ──────────────────────────────────────────────
type MatchType = '단식' | '복식' | '혼합복식' | '랠리' | '기타';
const TENNIS_PTS = ['0', '15', '30', '40', 'Ad'] as const;
type TennisPoint = typeof TENNIS_PTS[number];

type SetPt = 0 | 15 | 30 | 40 | 'Game';
type SetScore = { my: SetPt; opp: SetPt; deuce: boolean };

type Match = {
  id: string;
  date: string;
  type: MatchType;
  location: string;
  duration: string;
  sets: SetScore[];
};

// ── 헬퍼 ─────────────────────────────────────────────
const MATCH_TYPES: MatchType[] = ['단식', '복식', '혼합복식', '랠리', '기타'];

const SET_PTS: SetPt[] = [0, 15, 30, 40, '승'];
function nextPt(v: SetPt): SetPt { const i = SET_PTS.indexOf(v); return SET_PTS[Math.min(i + 1, 4)]; }
function prevPt(v: SetPt): SetPt { const i = SET_PTS.indexOf(v); return SET_PTS[Math.max(i - 1, 0)]; }

function matchResult(sets: SetScore[]): '승' | '패' | '-' {
  if (!sets.length) return '-';
  const myS  = sets.filter(s => s.my  === '승').length;
  const oppS = sets.filter(s => s.opp === '승').length;
  if (myS > oppS) return '승';
  if (oppS > myS) return '패';
  return '-';
}

function emptySet(): SetScore { return { my: 0, opp: 0, deuce: false }; }

// ── 장소 검색 모달 ────────────────────────────────────
function LocationPickerModal({
  visible, onSelect, onClose,
}: {
  visible: boolean;
  onSelect: (place: string) => void;
  onClose: () => void;
}) {
  const [region, setRegion] = useState<LocationRegion>('국내');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function search() {
    if (!query.trim()) return;
    setLoading(true);
    setError('');
    setResults([]);
    try {
      if (region === '국내') {
        const res = await fetch(
          `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(query)}&size=10`,
          { headers: { Authorization: `KakaoAK ${KAKAO_REST_KEY}` } }
        );
        const json = await res.json();
        if (!res.ok) throw new Error(json.message || '카카오 검색 오류');
        setResults((json.documents ?? []).map((d: any) => ({
          name: d.place_name,
          address: d.road_address_name || d.address_name,
        })));
      } else {
        const res = await fetch(
          `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(query)}&key=${GOOGLE_API_KEY}`
        );
        const json = await res.json();
        if (json.status !== 'OK' && json.status !== 'ZERO_RESULTS')
          throw new Error(json.error_message || 'Google 검색 오류');
        setResults((json.results ?? []).map((r: any) => ({
          name: r.name,
          address: r.formatted_address,
        })));
      }
    } catch (e: any) {
      setError(e.message ?? '검색 중 오류가 발생했어요');
    }
    setLoading(false);
  }

  function handleClose() {
    setQuery(''); setResults([]); setError('');
    onClose();
  }

  return (
    <Modal visible={visible} animationType="slide">
      <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
        {/* 헤더 */}
        <View style={lp.header}>
          <Text style={lp.title}>장소 검색</Text>
          <TouchableOpacity onPress={handleClose}>
            <Text style={lp.close}>닫기</Text>
          </TouchableOpacity>
        </View>

        {/* 탭: 국내 / 국외 / 직접입력 */}
        <View style={lp.toggle}>
          {(['국내', '국외', '직접입력'] as LocationRegion[]).map(r => (
            <TouchableOpacity
              key={r}
              style={[lp.toggleBtn, region === r && lp.toggleActive]}
              onPress={() => { setRegion(r); setResults([]); setError(''); }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {r === '국내' && (
                  <Image
                    source={{ uri: 'https://flagcdn.com/24x18/kr.png' }}
                    style={{ width: 24, height: 18 }}
                  />
                )}
                {r === '국외' && <Text>🌐</Text>}
                {r === '직접입력' && <Text>✏️</Text>}
                <Text style={[lp.toggleTxt, region === r && lp.toggleTxtActive]}>
                  {r === '국내' ? '국내' : r === '국외' ? '국외' : '직접입력'}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {/* 직접 입력 모드 */}
        {region === '직접입력' ? (
          <View style={lp.directWrap}>
            <StyledInput
              placeholder="장소명을 직접 입력해주세요"
              value={query}
              onChangeText={setQuery}
              autoFocus
              returnKeyType="done"
            />
            <TouchableOpacity
              style={[lp.searchBtn, { marginTop: 12, alignSelf: 'stretch', alignItems: 'center', padding: 12 }]}
              onPress={() => { if (query.trim()) { onSelect(query.trim()); handleClose(); } }}
            >
              <Text style={lp.searchBtnTxt}>확인</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* 지도 검색 */}
            <View style={lp.searchRow}>
              <StyledInput
                style={{ flex: 1 }}
                placeholder={region === '국내' ? '예: 올림픽공원 테니스장' : 'e.g. Roland Garros Paris'}
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={search}
                returnKeyType="search"
              />
              <TouchableOpacity style={lp.searchBtn} onPress={search}>
                <Text style={lp.searchBtnTxt}>검색</Text>
              </TouchableOpacity>
            </View>

            {loading && <ActivityIndicator style={{ marginTop: 30 }} color="#2e7d32" />}
            {!!error && <Text style={lp.error}>{error}</Text>}
            <FlatList
              data={results}
              keyExtractor={(_, i) => String(i)}
              contentContainerStyle={{ padding: 16 }}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={lp.resultItem}
                  onPress={() => { onSelect(`${item.name} (${item.address})`); handleClose(); }}
                >
                  <Text style={lp.resultName}>{item.name}</Text>
                  <Text style={lp.resultAddr}>{item.address}</Text>
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                !loading && query.length > 0 && !error
                  ? <Text style={lp.empty}>검색 결과가 없어요</Text>
                  : null
              }
            />
          </>
        )}
      </SafeAreaView>
    </Modal>
  );
}

// ── 드래그 시간 피커 ──────────────────────────────────
function SpinnerColumn({
  value, onChange, max, label,
}: {
  value: number; onChange: (v: number) => void; max: number; label: string;
}) {
  const dragY = useRef(0);
  const baseVal = useRef(value);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        dragY.current = 0;
        baseVal.current = value;
      },
      onPanResponderMove: (_, gs) => {
        const delta = Math.round((dragY.current - gs.dy) / 12);
        const next = (baseVal.current + delta + max + 1) % (max + 1);
        if (next !== value) onChange(next);
      },
    })
  ).current;

  const prev = (value - 1 + max + 1) % (max + 1);
  const next = (value + 1) % (max + 1);

  return (
    <View style={sp.col}>
      <Text style={sp.ghost}>{String(prev).padStart(2, '0')}</Text>
      <View style={sp.valueBox} {...panResponder.panHandlers}>
        <Text style={sp.value}>{String(value).padStart(2, '0')}</Text>
      </View>
      <Text style={sp.ghost}>{String(next).padStart(2, '0')}</Text>
      <Text style={sp.label}>{label}</Text>
    </View>
  );
}

function DurationPicker({
  hours, minutes, onChangeHours, onChangeMinutes,
}: {
  hours: number; minutes: number;
  onChangeHours: (h: number) => void; onChangeMinutes: (m: number) => void;
}) {
  return (
    <View style={sp.wrap}>
      <SpinnerColumn value={hours}   onChange={onChangeHours}   max={23} label="시간" />
      <Text style={sp.colon}>:</Text>
      <SpinnerColumn value={minutes} onChange={onChangeMinutes} max={59} label="분" />
    </View>
  );
}

// ── 커스텀 입력 (이탤릭 placeholder) ─────────────────
function StyledInput({
  value, onChangeText, placeholder, multiline, returnKeyType, autoFocus, onSubmitEditing, style,
}: {
  value: string; onChangeText: (t: string) => void; placeholder?: string;
  multiline?: boolean; returnKeyType?: 'done' | 'search'; autoFocus?: boolean;
  onSubmitEditing?: () => void; style?: object;
}) {
  return (
    <View style={[{ position: 'relative' }, style]}>
      <TextInput
        style={[s.input, style]}
        value={value}
        onChangeText={onChangeText}
        placeholder=""
        multiline={multiline}
        returnKeyType={returnKeyType}
        autoFocus={autoFocus}
        onSubmitEditing={onSubmitEditing}
      />
      {!value && placeholder ? (
        <Text style={s.inputPlaceholder} pointerEvents="none">{placeholder}</Text>
      ) : null}
    </View>
  );
}

// ── 세트 블록 ─────────────────────────────────────────
function SetBlock({
  index, set, onChange, onDelete,
}: {
  index: number; set: SetScore;
  onChange: (s: SetScore) => void; onDelete: () => void;
}) {
  const myWon  = set.my  === '승';
  const oppWon = set.opp === '승';
  const myLocked  = oppWon;
  const oppLocked = myWon;

  const flashAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.5)).current;

  function triggerFlash() {
    flashAnim.setValue(1);
    scaleAnim.setValue(0.5);
    Animated.parallel([
      Animated.sequence([
        Animated.timing(flashAnim, { toValue: 1, duration: 0, useNativeDriver: true }),
        Animated.delay(700),
        Animated.timing(flashAnim, { toValue: 0, duration: 400, useNativeDriver: true }),
      ]),
      Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true }),
    ]).start();
  }

  return (
    <View style={s.setBlock}>
      <View style={s.setHeader}>
        <Text style={s.setTitle}>Set {index + 1}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ alignItems: 'center' }}>
            <TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
              onPress={() => {
                const next = !set.deuce;
                onChange({ ...set, deuce: next });
                if (next) triggerFlash();
              }}
            >
              <Text style={[s.deuceIcon, set.deuce && s.deuceIconActive]}>⚡</Text>
              <Text style={[s.deuceTxt, set.deuce && s.deuceTxtActive]}>듀스</Text>
            </TouchableOpacity>
            <Animated.Text style={[s.deuceFlash, { opacity: flashAnim, transform: [{ scale: scaleAnim }] }]}>
              듀스!
            </Animated.Text>
          </View>
          <TouchableOpacity onPress={onDelete}><Text style={s.delTxt}>✕</Text></TouchableOpacity>
        </View>
      </View>

      <View style={s.setGames}>
        {/* 나 */}
        <View style={s.setScore}>
          <View style={s.setWinRow}>
            <Text style={s.sideLabel}>나</Text>
            {myWon && <Text style={s.winBadge}>✓</Text>}
          </View>
          <View style={s.stepper}>
            <TouchableOpacity style={s.step} onPress={() => onChange({ ...set, my: prevPt(set.my) })}>
              <Text style={s.stepTxt}>−</Text>
            </TouchableOpacity>
            <Text style={[s.stepVal, myWon && s.stepValWin]}>{set.my === '승' ? 'Game' : set.my}</Text>
            <TouchableOpacity
              style={[s.step, (myLocked && set.my === 40) && s.stepDisabled]}
              onPress={() => { if (!(myLocked && set.my === 40)) onChange({ ...set, my: nextPt(set.my) }); }}
            >
              <Text style={[s.stepTxt, (myLocked && set.my === 40) && s.stepTxtDisabled]}>+</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={s.setVs}>:</Text>

        {/* 상대 */}
        <View style={s.setScore}>
          <View style={s.setWinRow}>
            <Text style={s.sideLabel}>상대</Text>
            {oppWon && <Text style={s.winBadge}>✓</Text>}
          </View>
          <View style={s.stepper}>
            <TouchableOpacity style={s.step} onPress={() => onChange({ ...set, opp: prevPt(set.opp) })}>
              <Text style={s.stepTxt}>−</Text>
            </TouchableOpacity>
            <Text style={[s.stepVal, oppWon && s.stepValWin]}>{set.opp === '승' ? 'Game' : set.opp}</Text>
            <TouchableOpacity
              style={[s.step, (oppLocked && set.opp === 40) && s.stepDisabled]}
              onPress={() => { if (!(oppLocked && set.opp === 40)) onChange({ ...set, opp: nextPt(set.opp) }); }}
            >
              <Text style={[s.stepTxt, (oppLocked && set.opp === 40) && s.stepTxtDisabled]}>+</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

    </View>
  );
}

// ── 메인 앱 ───────────────────────────────────────────
export default function App() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [modal, setModal] = useState(false);

  // 폼 상태
  const [type, setType]         = useState<MatchType | null>(null);
  const [location, setLocation] = useState('');
  const [durationHours, setDurationHours]     = useState(0);
  const [durationMinutes, setDurationMinutes] = useState(0);
  const [durationDirect, setDurationDirect]   = useState('');
  const [durationManual, setDurationManual]   = useState(false);

  const [sets, setSets]         = useState<SetScore[]>([]);
  const [locationModal, setLocationModal] = useState(false);

  function resetForm() {
    setType(null); setLocation('');
    setDurationHours(0); setDurationMinutes(0);
    setDurationDirect(''); setDurationManual(false);
    setSets([]);
  }

  function save() {
    const [dh, dm] = durationDirect.split(':').map(n => parseInt(n) || 0);
    const duration = durationManual
      ? (dh > 0 || dm > 0 ? `${dh}시간 ${dm}분` : '')
      : (durationHours > 0 || durationMinutes > 0)
        ? `${durationHours}시간 ${durationMinutes}분`
        : '';
    const m: Match = {
      id: Date.now().toString(),
      date: new Date().toLocaleDateString('ko-KR'),
      type: type!,  location, duration, sets,
    };
    setMatches([m, ...matches]);
    resetForm();
    setModal(false);
  }

  const addSet = () => setSets([...sets, emptySet()]);
  const updateSet = (i: number, s: SetScore) => setSets(sets.map((os, idx) => idx === i ? s : os));
  const deleteSet = (i: number) => setSets(sets.filter((_, idx) => idx !== i));

  const isRally = type === '랠리' || type === '기타';
  const typeSelected = type !== null;

  return (
    <SafeAreaView style={s.root}>
      <StatusBar style="auto" />
      <View style={s.topBar}>
        <Text style={s.title}>🎾 테니스 기록</Text>
        <TouchableOpacity style={s.addBtn} onPress={() => setModal(true)}>
          <Text style={s.addBtnTxt}>+ 기록</Text>
        </TouchableOpacity>
      </View>

      {/* 기록 목록 */}
      <FlatList
        data={matches}
        keyExtractor={m => m.id}
        contentContainerStyle={{ padding: 16 }}
        renderItem={({ item }) => {
          const res = (item.type === '랠리' || item.type === '기타') ? item.type : matchResult(item.sets);
          return (
            <View style={s.card}>
              <View style={s.cardTop}>
                <Text style={s.cardDate}>{item.date}</Text>
                <Text style={[s.badge,
                  res === '승' ? s.win : res === '패' ? s.lose : s.neutral]}>
                  {res}
                </Text>
              </View>
              <Text style={s.cardType}>{item.type}</Text>
              {item.location ? <Text style={s.cardSub}>📍 {item.location}</Text> : null}
              {item.duration  ? <Text style={s.cardSub}>⏱ {item.duration}</Text> : null}
              {!isRally && item.sets.length > 0 && (
                <Text style={s.cardScore}>
                  {item.sets.map(st => `${st.my}-${st.opp}`).join('  ')}
                </Text>
              )}
            </View>
          );
        }}
        ListEmptyComponent={<Text style={s.empty}>아직 기록된 경기가 없어요</Text>}
      />

      {/* 입력 모달 */}
      <Modal visible={modal} animationType="slide">
        <SafeAreaView style={s.root}>
          <View style={s.topBar}>
            <Text style={s.title}>새 경기 기록</Text>
            <TouchableOpacity onPress={() => { resetForm(); setModal(false); }}>
              <Text style={s.cancelTxt}>취소</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={s.form}>

            {/* 경기 유형 */}
            <Text style={s.label}>경기 유형</Text>
            <View style={s.chips}>
              {MATCH_TYPES.map(t => (
                <TouchableOpacity key={t}
                  style={[s.chip, type === t && s.chipActive]}
                  onPress={() => setType(t)}>
                  <Text style={[s.chipTxt, type === t && s.chipTxtActive]}>{t}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {typeSelected && (
              <>
                {/* 경기 위치 (선택) */}
                <Text style={s.label}>경기 위치 <Text style={s.optional}>(선택)</Text></Text>
                <TouchableOpacity style={s.locationBtn} onPress={() => setLocationModal(true)}>
                  <Text style={location ? s.locationTxt : s.locationPlaceholder} numberOfLines={1}>
                    {location || '📍 지도에서 검색'}
                  </Text>
                  {location ? (
                    <TouchableOpacity onPress={() => setLocation('')}>
                      <Text style={s.locationClear}>✕</Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={s.locationArrow}>›</Text>
                  )}
                </TouchableOpacity>
                <LocationPickerModal
                  visible={locationModal}
                  onSelect={setLocation}
                  onClose={() => setLocationModal(false)}
                />

                {/* 경기 시간 (선택) */}
                <View style={s.labelRow}>
                  <Text style={s.label}>총 경기 시간 <Text style={s.optional}>(선택)</Text></Text>
                  <TouchableOpacity onPress={() => setDurationManual(v => !v)}>
                    <Text style={s.labelBtn}>
                      {durationManual ? '드래그 입력' : '직접 입력'}
                    </Text>
                  </TouchableOpacity>
                </View>
                {durationManual ? (
                  <View style={s.directTimeRow}>
                    <View style={s.directTimeField}>
                      <TextInput
                        style={s.directTimeInput}
                        value={durationDirect.split(':')[0] ?? ''}
                        onChangeText={v => {
                          const n = parseInt(v.replace(/[^0-9]/g, '')) || 0;
                          const h = String(Math.min(n, 23));
                          const m = durationDirect.split(':')[1] ?? '0';
                          setDurationDirect(`${h}:${m}`);
                        }}
                        keyboardType="numeric"
                        maxLength={2}
                        placeholder="0"
                        placeholderTextColor="#bbb"
                      />
                      <Text style={s.directTimeLabel}>시간</Text>
                    </View>
                    <Text style={s.directTimeColon}>:</Text>
                    <View style={s.directTimeField}>
                      <TextInput
                        style={s.directTimeInput}
                        value={durationDirect.split(':')[1] ?? ''}
                        onChangeText={v => {
                          const n = parseInt(v.replace(/[^0-9]/g, '')) || 0;
                          const m = String(Math.min(n, 59));
                          const h = durationDirect.split(':')[0] ?? '0';
                          setDurationDirect(`${h}:${m}`);
                        }}
                        keyboardType="numeric"
                        maxLength={2}
                        placeholder="0"
                        placeholderTextColor="#bbb"
                      />
                      <Text style={s.directTimeLabel}>분</Text>
                    </View>
                  </View>
                ) : (
                  <DurationPicker
                    hours={durationHours} minutes={durationMinutes}
                    onChangeHours={setDurationHours} onChangeMinutes={setDurationMinutes}
                  />
                )}
              </>
            )}

            {/* 점수 (랠리/기타면 숨김) */}
            {typeSelected && !isRally && (
              <>
                <Text style={s.label}>세트 점수</Text>
                {sets.map((st, i) => (
                  <SetBlock key={i} index={i} set={st}
                    onChange={ns => updateSet(i, ns)}
                    onDelete={() => deleteSet(i)} />
                ))}
                <TouchableOpacity style={s.addSetBtn} onPress={addSet}>
                  <Text style={s.addSetTxt}>+ 세트 추가</Text>
                </TouchableOpacity>
              </>
            )}

            {typeSelected && (
              <TouchableOpacity style={s.saveBtn} onPress={save}>
                <Text style={s.saveTxt}>저장</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// ── 스타일 ────────────────────────────────────────────
const GREEN = '#2e7d32';
const RED   = '#c62828';
const GRAY  = '#888';

const s = StyleSheet.create({
  root:       { flex: 1, backgroundColor: '#f5f5f5' },
  topBar:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  title:      { fontSize: 22, fontWeight: 'bold' },
  addBtn:     { backgroundColor: GREEN, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  addBtnTxt:  { color: '#fff', fontWeight: 'bold' },
  cancelTxt:  { color: RED, fontSize: 16 },
  form:       { padding: 16, paddingBottom: 40 },
  label:      { fontSize: 14, fontWeight: '600', color: '#333', marginTop: 16, marginBottom: 6 },
  labelRow:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, marginBottom: 6 },
  labelBtn:   { fontSize: 13, color: GREEN, fontWeight: '600' },
  directTimeRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#ddd', padding: 16 },
  directTimeField: { alignItems: 'center' },
  directTimeInput: { fontSize: 32, fontWeight: 'bold', color: GREEN, textAlign: 'center', width: 70, backgroundColor: '#f0f7f0', borderRadius: 10, paddingVertical: 8 },
  directTimeLabel: { fontSize: 12, color: GRAY, marginTop: 4 },
  directTimeColon: { fontSize: 28, fontWeight: 'bold', color: '#ccc', marginBottom: 16 },
  optional:   { fontWeight: '400', color: GRAY },
  input:      { backgroundColor: '#fff', borderRadius: 8, padding: 10, fontSize: 15, borderWidth: 1, borderColor: '#ddd' },
  inputPlaceholder: { position: 'absolute', top: 10, left: 10, fontSize: 15, color: '#bbb', fontStyle: 'italic', pointerEvents: 'none' },

  // 칩
  chips:      { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip:       { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: '#ccc', backgroundColor: '#fff' },
  chipActive: { backgroundColor: GREEN, borderColor: GREEN },
  chipTxt:    { color: '#333', fontSize: 13 },
  chipTxtActive: { color: '#fff', fontWeight: 'bold' },

  // 세트
  setBlock:   { backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, marginTop: 6 },
  setHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
  setTitle:   { fontWeight: 'bold', fontSize: 13 },
  setGames:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 4 },
  setScore:   { alignItems: 'center' },
  setVs:      { fontSize: 16, color: GRAY },
  stepper:    { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  step:       { backgroundColor: '#eee', width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stepTxt:    { fontSize: 15, lineHeight: 20 },
  stepVal:     { fontSize: 16, fontWeight: 'bold', marginHorizontal: 8, minWidth: 36, textAlign: 'center' },
  stepValWin:  { color: GREEN },
  setWinRow:   { flexDirection: 'row', alignItems: 'center', gap: 4 },
  winBadge:       { fontSize: 14, color: GREEN, fontWeight: 'bold' },
  stepDisabled:    { backgroundColor: '#f5f5f5' },
  stepTxtDisabled: { color: '#ddd' },
  deuceIcon:       { fontSize: 14, color: '#aaa' },
  deuceIconActive: { color: '#f9a825' },
  deuceTxt:        { fontSize: 12, color: '#aaa' },
  deuceTxtActive:  { color: '#f9a825', fontWeight: 'bold' },
  deuceFlash:      { position: 'absolute', top: -18, fontSize: 12, fontWeight: 'bold', color: '#f9a825', width: 40, textAlign: 'center' },
  addSetBtn:   { marginTop: 10, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: GREEN, borderStyle: 'dashed', alignItems: 'center' },
  addSetTxt:  { color: GREEN, fontWeight: 'bold' },

  sideLabel:  { fontSize: 11, color: GRAY, marginBottom: 2, textAlign: 'center' },
  delBtn:     { position: 'absolute', top: 8, right: 0 },
  delTxt:     { color: '#ccc', fontSize: 14 },

  // 저장 버튼
  saveBtn:    { backgroundColor: GREEN, borderRadius: 10, padding: 14, alignItems: 'center', marginTop: 24 },
  saveTxt:    { color: '#fff', fontWeight: 'bold', fontSize: 16 },

  // 카드
  card:       { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 10 },
  cardTop:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardDate:   { color: GRAY, fontSize: 12 },
  badge:      { paddingHorizontal: 10, paddingVertical: 2, borderRadius: 10, fontWeight: 'bold', fontSize: 14 },
  win:        { backgroundColor: '#e8f5e9', color: GREEN },
  lose:       { backgroundColor: '#ffebee', color: RED },
  neutral:    { backgroundColor: '#eeeeee', color: GRAY },
  cardType:   { fontSize: 15, fontWeight: '600', marginTop: 4 },
  cardSub:    { color: GRAY, fontSize: 13, marginTop: 2 },
  cardScore:  { fontSize: 16, fontWeight: 'bold', marginTop: 6, color: '#333' },
  empty:      { textAlign: 'center', color: '#aaa', marginTop: 60, fontSize: 15 },

  // 위치 버튼
  locationBtn:         { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#fff', borderRadius: 8, padding: 10, borderWidth: 1, borderColor: '#ddd' },
  locationTxt:         { flex: 1, fontSize: 15, color: '#333' },
  locationPlaceholder: { flex: 1, fontSize: 15, color: '#aaa' },
  locationClear:       { color: '#aaa', fontSize: 16, paddingLeft: 8 },
  locationArrow:       { color: '#aaa', fontSize: 20 },
});

// ── DurationPicker 스타일 ─────────────────────────────
const sp = StyleSheet.create({
  wrap:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#ddd', paddingVertical: 6, gap: 8 },
  col:      { alignItems: 'center', width: 70 },
  valueBox: { backgroundColor: '#f0f7f0', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 16, marginVertical: 2 },
  value:    { fontSize: 24, fontWeight: 'bold', color: '#2e7d32' },
  ghost:    { fontSize: 14, color: '#ccc', fontWeight: '500' },
  label:    { fontSize: 11, color: '#888', marginTop: 2 },
  colon:    { fontSize: 22, fontWeight: 'bold', color: '#ccc', marginBottom: 12 },
});

// ── LocationPicker 전용 스타일 ─────────────────────────
const lp = StyleSheet.create({
  header:        { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderColor: '#eee' },
  title:         { fontSize: 18, fontWeight: 'bold' },
  close:         { color: '#c62828', fontSize: 16 },
  toggle:        { flexDirection: 'row', margin: 16, gap: 8 },
  toggleBtn:     { flex: 1, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#ccc', alignItems: 'center' },
  toggleActive:  { backgroundColor: '#2e7d32', borderColor: '#2e7d32' },
  toggleTxt:     { color: '#333', fontSize: 14 },
  toggleTxtActive: { color: '#fff', fontWeight: 'bold' },
  searchRow:     { flexDirection: 'row', marginHorizontal: 16, gap: 8 },
  searchInput:   { flex: 1, borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, fontSize: 15, backgroundColor: '#fff' },
  searchBtn:     { backgroundColor: '#2e7d32', borderRadius: 8, paddingHorizontal: 16, justifyContent: 'center' },
  searchBtnTxt:  { color: '#fff', fontWeight: 'bold' },
  resultItem:    { backgroundColor: '#fff', borderRadius: 8, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#eee' },
  resultName:    { fontSize: 15, fontWeight: '600', color: '#333' },
  resultAddr:    { fontSize: 13, color: '#888', marginTop: 2 },
  error:         { color: '#c62828', textAlign: 'center', margin: 16 },
  empty:         { textAlign: 'center', color: '#aaa', marginTop: 40 },
  directWrap:    { margin: 16 },
  directInput:   { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 15, backgroundColor: '#fff' },
});
