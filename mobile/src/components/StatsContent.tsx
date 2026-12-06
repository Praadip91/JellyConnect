import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { normalizeId } from '../domain/history';
import {
  allowedGranularities,
  defaultGranularity,
  formatFrenchDate,
  MIN_PLAYS_FOR_CHARTS,
  timeline,
  type Bucket,
  type Granularity,
  type Period,
} from '../domain/stats';
import { useUsers } from '../hooks/useServer';
import { STATS_ROW_LIMIT, useFirstPlay, useStats } from '../hooks/useStats';
import type { RootStackParamList } from '../navigation/types';
import { colors, spacing, typography } from '../theme';
import { formatDurationHuman } from '../utils/format';
import { BarChart, RankRow, SplitBar, type BarDatum } from './charts';
import { dateFormat, decimal } from '../i18n/locale';
import { Chips } from './Chips';
import { Avatar, Poster } from './media';
import {
  Button,
  Card,
  EmptyState,
  Loading,
  SectionTitle,
  StatTile,
} from './ui';

type Metric = 'time' | 'count';

const monthFormatter = () => dateFormat({ month: 'short' });
const monthLongFormatter = () => dateFormat({ month: 'long', year: 'numeric' });
const dayLongFormatter = () =>
  dateFormat({ weekday: 'long', day: 'numeric', month: 'long' });

const shortDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getDate()}/${d.getMonth() + 1}`;
};

/** Axe des durées : heures au-delà d'une heure, sinon minutes. */
export function formatAxisDuration(seconds: number): string {
  return seconds >= 3600
    ? decimal(`${Math.round(seconds / 360) / 10} h`)
    : `${Math.round(seconds / 60)} min`;
}

/**
 * Statistiques d'une période (Playback Reporting), pour tout le serveur ou un utilisateur.
 * Aucune valeur n'est inventée : sous le seuil de lectures, « Pas encore assez de données ».
 */
export function StatsContent({
  period,
  userId = null,
}: {
  period: Period;
  userId?: string | null;
}) {
  const { t } = useTranslation();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const query = useStats(period, userId);
  const first = useFirstPlay();
  const users = useUsers();
  const [metric, setMetric] = useState<Metric>('time');
  const allowed = useMemo(() => allowedGranularities(period), [period]);
  const [granularity, setGranularity] = useState<Granularity>(() =>
    defaultGranularity(period),
  );
  useEffect(() => {
    setGranularity(defaultGranularity(period));
  }, [period]);
  const g = allowed.includes(granularity) ? granularity : allowed[0] ?? 'month';

  const stats = query.stats;
  const buckets = useMemo<Bucket[]>(
    () => (stats ? timeline(stats.plays, period, g) : []),
    [stats, period, g],
  );

  const userInfo = useMemo(() => {
    const map = new Map<string, { name: string; tag: string | null }>();
    for (const u of users.data ?? []) {
      if (u.Id) {
        map.set(normalizeId(u.Id), {
          name: u.Name ?? '?',
          tag: u.PrimaryImageTag ?? null,
        });
      }
    }
    return map;
  }, [users.data]);

  if (query.prMissing) {
    return (
      <EmptyState
        icon="puzzle-outline"
        title={t('stats.title')}
        message={t('stats.prMissing')}
      />
    );
  }
  if (query.pluginsLoading || query.isLoading) {
    return <Loading />;
  }
  if (query.isError || !stats) {
    return (
      <EmptyState
        icon="alert-outline"
        title={t('stats.error')}
        action={
          <Button
            label={t('common.retry')}
            variant="secondary"
            onPress={() => {
              void query.refetch();
            }}
          />
        }
      />
    );
  }

  const s = stats.summary;
  const since =
    first.data?.firstTs != null ? formatFrenchDate(first.data.firstTs) : null;

  const tiles = (
    <View style={styles.tiles}>
      <View style={styles.tileRow}>
        <StatTile
          label={t('stats.plays')}
          value={s.plays}
          icon="play-circle-outline"
        />
        <StatTile
          label={t('stats.watchTime')}
          value={formatDurationHuman(s.seconds * 1000)}
          icon="clock-outline"
        />
      </View>
      <View style={styles.tileRow}>
        {userId ? null : (
          <StatTile
            label={t('stats.users')}
            value={s.users}
            icon="account-multiple-outline"
          />
        )}
        <StatTile label={t('stats.items')} value={s.items} icon="filmstrip" />
      </View>
    </View>
  );

  if (s.plays < MIN_PLAYS_FOR_CHARTS) {
    return (
      <View>
        {tiles}
        <EmptyState
          icon="chart-bar"
          title={t('stats.notEnough')}
          message={
            since
              ? t('stats.notEnoughHint', {
                  count: MIN_PLAYS_FOR_CHARTS,
                  date: since,
                })
              : t('stats.notEnoughNoDate', { count: MIN_PLAYS_FOR_CHARTS })
          }
        />
      </View>
    );
  }

  const bucketLabel = (b: Bucket) =>
    g === 'month'
      ? monthFormatter().format(new Date(b.start)).replace('.', '')
      : shortDay(b.start);
  const bucketTitle = (b: Bucket) =>
    g === 'day'
      ? dayLongFormatter().format(new Date(b.start))
      : g === 'week'
      ? t('stats.weekOf', { date: shortDay(b.start) })
      : monthLongFormatter().format(new Date(b.start));
  const evolution: BarDatum[] = buckets.map(b => ({
    key: String(b.start),
    label: bucketLabel(b),
    value: metric === 'time' ? b.seconds : b.count,
    detail: `${bucketTitle(b)} : ${formatDurationHuman(b.seconds * 1000)} · ${t(
      'stats.playsCount',
      { count: b.count },
    )}`,
  }));
  const hours: BarDatum[] = s.hours.map((count, hour) => ({
    key: String(hour),
    label: `${hour}h`,
    value: count,
    detail: t('stats.hourDetail', { hour, count }),
  }));
  const maxUser = s.byUser[0]?.seconds ?? 0;
  const maxMovie = s.topMovies[0]?.seconds ?? 0;
  const maxSeries = stats.topSeries[0]?.seconds ?? 0;
  const maxClient = s.clients[0]?.seconds ?? 0;
  const ratio = (v: number, max: number) => (max > 0 ? v / max : 0);
  const rankValue = (seconds: number, count: number) =>
    `${formatDurationHuman(seconds * 1000)} · ${count}×`;

  return (
    <View>
      {tiles}
      {since ? (
        <Text style={[typography.caption, styles.since]}>
          {t('stats.since', { date: since })}
        </Text>
      ) : null}
      {stats.truncated ? (
        <Text style={[typography.caption, styles.warning]}>
          {t('stats.truncated', { count: STATS_ROW_LIMIT })}
        </Text>
      ) : null}

      <SectionTitle>{t('stats.evolution')}</SectionTitle>
      <Card style={styles.chartCard}>
        <View style={styles.chartControls}>
          <Chips<Metric>
            options={[
              { value: 'time', label: t('stats.byTime') },
              { value: 'count', label: t('stats.byCount') },
            ]}
            value={metric}
            onChange={setMetric}
          />
          {allowed.length > 1 ? (
            <Chips<Granularity>
              options={allowed.map(x => ({
                value: x,
                label: t(`stats.granularity.${x}`),
              }))}
              value={g}
              onChange={setGranularity}
            />
          ) : null}
        </View>
        <BarChart
          data={evolution}
          color={metric === 'time' ? colors.primary : colors.accent}
          formatAxis={v =>
            metric === 'time' ? formatAxisDuration(v) : String(v)
          }
        />
      </Card>

      {!userId && s.byUser.length > 0 ? (
        <>
          <SectionTitle>{t('stats.userRanking')}</SectionTitle>
          <Card>
            {s.byUser.map((u, i) => {
              const info = userInfo.get(u.userId);
              const name = info?.name ?? '?';
              return (
                <RankRow
                  key={u.userId}
                  rank={i + 1}
                  label={name}
                  value={rankValue(u.seconds, u.count)}
                  ratio={ratio(u.seconds, maxUser)}
                  color={colors.primary}
                  left={
                    <Avatar
                      userId={u.userId}
                      tag={info?.tag ?? null}
                      name={name}
                      size={32}
                    />
                  }
                  onPress={() =>
                    navigation.navigate('UserDetail', {
                      userId: u.userId,
                      userName: name,
                    })
                  }
                />
              );
            })}
          </Card>
        </>
      ) : null}

      <SectionTitle>{t('stats.topMovies')}</SectionTitle>
      <Card>
        {s.topMovies.length === 0 ? (
          <Text style={typography.caption}>{t('stats.none')}</Text>
        ) : (
          s.topMovies.map((m, i) => (
            <RankRow
              key={m.key}
              rank={i + 1}
              label={m.name}
              sublabel={
                userId ? undefined : t('stats.viewers', { count: m.users })
              }
              value={rankValue(m.seconds, m.count)}
              ratio={ratio(m.seconds, maxMovie)}
              left={<Poster itemId={m.itemId} tag={null} width={32} />}
            />
          ))
        )}
      </Card>

      <SectionTitle>{t('stats.topSeries')}</SectionTitle>
      <Card>
        {stats.topSeries.length === 0 ? (
          <Text style={typography.caption}>{t('stats.none')}</Text>
        ) : (
          stats.topSeries.map((m, i) => (
            <RankRow
              key={m.key}
              rank={i + 1}
              label={m.name}
              sublabel={
                userId ? undefined : t('stats.viewers', { count: m.users })
              }
              value={rankValue(m.seconds, m.count)}
              ratio={ratio(m.seconds, maxSeries)}
              color={colors.completed}
              left={
                <Poster
                  itemId={m.posterItemId ?? m.itemId}
                  tag={m.posterTag}
                  width={32}
                />
              }
            />
          ))
        )}
      </Card>

      <SectionTitle>{t('stats.split')}</SectionTitle>
      <Card>
        <SplitBar
          parts={[
            {
              key: 'movies',
              label: t('stats.movies'),
              value: s.movies.seconds,
              color: colors.primary,
              detail: `${formatDurationHuman(s.movies.seconds * 1000)} · ${t(
                'stats.playsCount',
                { count: s.movies.count },
              )}`,
            },
            {
              key: 'series',
              label: t('stats.series'),
              value: s.episodes.seconds,
              color: colors.accent,
              detail: `${formatDurationHuman(s.episodes.seconds * 1000)} · ${t(
                'stats.playsCount',
                { count: s.episodes.count },
              )}`,
            },
          ]}
        />
      </Card>

      <SectionTitle>{t('stats.hours')}</SectionTitle>
      <Card>
        <BarChart
          data={hours}
          color={colors.accent}
          formatAxis={v => String(v)}
          labelEvery={3}
        />
      </Card>

      <SectionTitle>{t('stats.methods')}</SectionTitle>
      <Card>
        <SplitBar
          parts={[
            {
              key: 'dp',
              label: t('playMethod.DirectPlay'),
              value: s.methods.DirectPlay,
              color: colors.directPlay,
              detail: t('stats.playsCount', { count: s.methods.DirectPlay }),
            },
            {
              key: 'ds',
              label: t('playMethod.DirectStream'),
              value: s.methods.DirectStream,
              color: colors.directStream,
              detail: t('stats.playsCount', { count: s.methods.DirectStream }),
            },
            {
              key: 'tc',
              label: t('playMethod.Transcode'),
              value: s.methods.Transcode,
              color: colors.transcode,
              detail: t('stats.playsCount', { count: s.methods.Transcode }),
            },
            ...(s.methods.Other > 0
              ? [
                  {
                    key: 'other',
                    label: t('common.unknown'),
                    value: s.methods.Other,
                    color: colors.textMuted,
                    detail: t('stats.playsCount', { count: s.methods.Other }),
                  },
                ]
              : []),
          ]}
        />
      </Card>

      <SectionTitle>{t('stats.clients')}</SectionTitle>
      <Card>
        {s.clients.map(c => (
          <RankRow
            key={c.name}
            label={c.name}
            value={rankValue(c.seconds, c.count)}
            ratio={ratio(c.seconds, maxClient)}
            color={colors.directStream}
          />
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { gap: spacing.sm, marginTop: spacing.md },
  tileRow: { flexDirection: 'row', gap: spacing.sm },
  since: { marginTop: spacing.sm },
  warning: { marginTop: spacing.sm, color: colors.paused },
  chartCard: { gap: spacing.sm },
  chartControls: { gap: spacing.xs },
});
