/**
 * Sous-ensemble des DTO de l'API Jellyfin 12.4 (OpenAPI officielle).
 * Tous les champs sont optionnels : Jellyfin omet ou renvoie null selon le
 * client, le type de média et la version. Ne jamais supposer leur présence.
 */

export type PlayMethod = 'Transcode' | 'DirectStream' | 'DirectPlay';

export interface PublicSystemInfo {
  Id?: string | null;
  ServerName?: string | null;
  Version?: string | null;
  ProductName?: string | null;
  StartupWizardCompleted?: boolean | null;
}

export interface SystemInfo extends PublicSystemInfo {
  OperatingSystemDisplayName?: string | null;
  HasUpdateAvailable?: boolean | null;
}

export interface UserPolicy {
  IsAdministrator?: boolean | null;
  IsDisabled?: boolean | null;
}

export interface UserDto {
  Id?: string | null;
  Name?: string | null;
  PrimaryImageTag?: string | null;
  LastActivityDate?: string | null;
  LastLoginDate?: string | null;
  Policy?: UserPolicy | null;
}

export interface AuthenticationResult {
  User?: UserDto | null;
  AccessToken?: string | null;
  ServerId?: string | null;
}

export interface BaseItemDto {
  Id?: string | null;
  Name?: string | null;
  Type?: string | null; // Movie, Episode, Audio, TvChannel…
  MediaType?: string | null;
  SeriesName?: string | null;
  SeriesId?: string | null;
  SeasonId?: string | null;
  ParentIndexNumber?: number | null; // saison
  IndexNumber?: number | null; // épisode
  RunTimeTicks?: number | null;
  ProductionYear?: number | null;
  ImageTags?: Record<string, string> | null;
  SeriesPrimaryImageTag?: string | null;
  ParentBackdropItemId?: string | null;
  BackdropImageTags?: string[] | null;
  Album?: string | null;
  AlbumArtist?: string | null;
  ChannelName?: string | null;
  Width?: number | null;
  Height?: number | null;
  /** Présent quand la requête précise un utilisateur (userId). */
  UserData?: UserItemDataDto | null;
}

/** État de lecture d'un média pour un utilisateur (ce que Jellyfin retient de la dernière lecture). */
export interface UserItemDataDto {
  Played?: boolean | null;
  PlayedPercentage?: number | null;
  PlaybackPositionTicks?: number | null;
  PlayCount?: number | null;
  LastPlayedDate?: string | null;
}

export interface PlayerStateInfo {
  PositionTicks?: number | null;
  IsPaused?: boolean | null;
  PlayMethod?: PlayMethod | null;
}

export interface TranscodingInfo {
  AudioCodec?: string | null;
  VideoCodec?: string | null;
  Container?: string | null;
  IsVideoDirect?: boolean | null;
  IsAudioDirect?: boolean | null;
  Bitrate?: number | null;
  Framerate?: number | null;
  CompletionPercentage?: number | null;
  Width?: number | null;
  Height?: number | null;
  AudioChannels?: number | null;
  HardwareAccelerationType?: string | null;
  TranscodeReasons?: string[] | null;
}

export interface SessionInfoDto {
  Id?: string | null;
  UserId?: string | null;
  UserName?: string | null;
  UserPrimaryImageTag?: string | null;
  Client?: string | null;
  ApplicationVersion?: string | null;
  DeviceName?: string | null;
  DeviceType?: string | null;
  DeviceId?: string | null;
  RemoteEndPoint?: string | null;
  LastActivityDate?: string | null;
  LastPlaybackCheckIn?: string | null;
  LastPausedDate?: string | null;
  IsActive?: boolean | null;
  NowPlayingItem?: BaseItemDto | null;
  PlayState?: PlayerStateInfo | null;
  TranscodingInfo?: TranscodingInfo | null;
}

export interface PluginInfo {
  Id?: string | null;
  Name?: string | null;
  Version?: string | null;
  Status?: string | null; // Active, Restart, Deleted, Superceded, Malfunctioned, NotSupported, Disabled
}

export interface ServerConfiguration {
  MaxResumePct?: number | null;
  MinResumePct?: number | null;
}

export interface ActivityLogEntry {
  Id?: number | null;
  Name?: string | null;
  Overview?: string | null;
  ShortOverview?: string | null;
  Type?: string | null; // VideoPlayback, VideoPlaybackStopped, SessionStarted…
  ItemId?: string | null;
  Date?: string | null;
  UserId?: string | null;
  UserPrimaryImageTag?: string | null;
  Severity?: string | null;
}

export interface QueryResult<T> {
  Items?: T[] | null;
  TotalRecordCount?: number | null;
}
