export interface GalgameImage {
  url: string;
  hash?: string;
  width?: number | null;
  height?: number | null;
  thumbhash?: string | null;
  sexual?: string | null;
}

export interface GalgameLocalizedText {
  value: string;
  is_machine?: boolean;
}

export interface GalgameCompanyRef {
  object?: string;
  id: string;
  display_name: string;
  latin?: string | null;
}

export interface GalgameWorkSummary {
  object?: string;
  id: string;
  display_name: string;
  latin?: string | null;
  localized?: Record<string, GalgameLocalizedText>;
  cover?: GalgameImage | null;
  cover_sfw?: GalgameImage | null;
  is_nsfw?: boolean;
  is_published?: boolean;
  release_date?: string | null;
  release_date_precision?: string | null;
  maker?: GalgameCompanyRef | null;
  view_count?: number;
  like_count?: number;
  rating_score?: number | null;
  rating_count?: number;
  resource_platforms?: string[];
  resource_languages?: string[];
  resource_updated_at?: string | null;
}

export interface GalgameWork extends GalgameWorkSummary {
  content_rating?: string;
  aliases?: string[];
  intros?: {
    locale: string;
    value: string;
    is_machine?: boolean;
    data_source?: string | null;
  }[];
  links?: { site: string; url: string }[];
  screenshots?: {
    image?: GalgameImage | null;
    caption?: string;
    site?: string;
  }[];
  tags?: {
    id: string;
    display_name: string;
    is_sexual?: boolean;
    tag_kind?: string;
    catalog_work_count?: number;
    spoiler?: string;
  }[];
  companies?: GalgameCompanyRef[];
  engines?: { id: string; display_name: string }[];
  series?: { id: string; display_name: string }[];
  roster?: {
    id: string;
    display_name: string;
    latin?: string | null;
    image?: GalgameImage | null;
    figure?: GalgameImage | null;
    character_kind?: string;
    spoiler?: string;
    voices?: { id: string; display_name: string; latin?: string | null }[];
  }[];
  credits?: {
    role_key: string;
    display_name: string;
    people: {
      id: string;
      display_name: string;
      latin?: string | null;
    }[];
  }[];
  related_works?: GalgameWorkSummary[];
  external_ratings?: {
    site: string;
    rating_value: number;
    vote_count: number;
  }[];
}

export interface GalgameListPage {
  object?: string;
  items: GalgameWorkSummary[];
  total: number;
  total_relation?: string;
}

export interface GalgameCalendarMonth {
  object?: string;
  calendar_month: string;
  today_date: string;
  items: GalgameWorkSummary[];
}

export interface GalgameRankingEntry {
  object?: string;
  rank: number;
  metric_value: number;
  work?: GalgameWorkSummary;
  work_summary?: GalgameWorkSummary;
}

export interface GalgameRankingList {
  object?: string;
  items: GalgameRankingEntry[];
}

export interface GalgameUserRef {
  id: string;
  name?: string | null;
  avatar?: GalgameImage | null;
}

export interface GalgameResource {
  id: string;
  resource_type: string;
  resource_languages: string[];
  resource_platforms: string[];
  resource_runtimes?: string[];
  title: string;
  version_label?: string | null;
  size: string;
  provider_names: string[];
  state: string;
  view_count?: number;
  download_count: number;
  like_count?: number;
  comment_count?: number;
  created_at: string;
  updated_at: string;
  author?: GalgameUserRef;
  content?: { object?: string; children?: unknown[] } | null;
  work?: {
    id: string;
    display_name: string;
    is_nsfw?: boolean;
    cover?: GalgameImage | null;
    cover_sfw?: GalgameImage | null;
    localized?: Record<string, GalgameLocalizedText>;
  } | null;
}

export interface GalgameResourceList {
  items: GalgameResource[];
  total: number;
  total_relation?: string;
}

export interface GalgameResourceDownload {
  object?: string;
  download_urls: string[];
  extraction_code: string;
  archive_password: string;
}

export interface GalgameWallComment {
  id: string;
  subject_type?: string;
  subject_id?: string;
  parent_comment_id?: string | null;
  root_comment_id?: string | null;
  author?: GalgameUserRef;
  addressee?: GalgameUserRef | null;
  state?: string;
  content?: { object?: string; children?: unknown[] };
  like_count?: number;
  created_at: string;
  edited_at?: string | null;
}

export interface GalgameWallCommentPage {
  items: GalgameWallComment[];
  next_cursor?: string | null;
}

export interface GalgameRating {
  id: string;
  author?: GalgameUserRef;
  overall: number;
  recommend?: string;
  play_status?: string;
  spoiler_level?: string;
  short_summary?: string;
  short_summary_text?: string;
  like_count?: number;
  comment_count?: number;
  created_at: string;
  updated_at?: string;
}

export interface GalgameRatingPage {
  items: GalgameRating[];
  total: number;
  total_relation?: string;
}

export interface GalgameCompany {
  id: string;
  display_name: string;
  latin?: string | null;
  localized?: Record<string, GalgameLocalizedText>;
  company_kind?: string;
  logo?: GalgameImage | null;
  aliases?: string[];
  catalog_work_count?: number;
  lang?: string | null;
  links?: { site: string; url: string }[];
  intros?: {
    locale: string;
    value: string;
    is_machine?: boolean;
  }[];
  follower_count?: number;
}

export interface GalgameCompanyList {
  items: GalgameCompany[];
  total: number;
  total_relation?: string;
}

export interface GalgameCompanyWork {
  object?: string;
  work_summary: GalgameWorkSummary;
  via_company?: unknown;
}

export interface GalgameCompanyWorkList {
  items: GalgameCompanyWork[];
  total: number;
  total_relation?: string;
}

export interface GalgameTag {
  id: string;
  display_name: string;
  latin?: string | null;
  localized?: Record<string, GalgameLocalizedText>;
  tag_kind?: string;
  is_sexual?: boolean;
  catalog_work_count?: number;
  descendant_count?: number;
  is_hidden?: boolean;
  intros?: {
    locale: string;
    value: string;
    is_machine?: boolean;
  }[];
  parent_tags?: GalgameTag[];
  subtags?: GalgameTag[];
  ancestors?: GalgameTag[];
}

export interface GalgameTagList {
  items: GalgameTag[];
  total: number;
  total_relation?: string;
}

export interface GalgameSeries {
  id: string;
  display_name: string;
  latin?: string | null;
  localized?: Record<string, GalgameLocalizedText>;
  has_nsfw_works?: boolean;
  catalog_work_count?: number;
  listed_work_count?: number;
  sample_works?: GalgameWorkSummary[];
  intros?: {
    locale: string;
    value: string;
    is_machine?: boolean;
  }[];
}

export interface GalgameSeriesList {
  items: GalgameSeries[];
  total: number;
  total_relation?: string;
}

export interface GalgameTrait {
  id: string;
  display_name: string;
  latin?: string | null;
  is_sexual?: boolean;
  trait_group?: string;
}

export interface GalgameCharacter {
  id: string;
  display_name: string;
  latin?: string | null;
  localized?: Record<string, GalgameLocalizedText>;
  lang?: string | null;
  image?: GalgameImage | null;
  figure?: GalgameImage | null;
  intros?: {
    locale: string;
    value: string;
    is_machine?: boolean;
  }[];
  traits?: GalgameTrait[];
  links?: { site: string; url: string }[];
  catalog_work_count?: number;
  matched_traits?: GalgameTrait[];
}

export interface GalgameCharacterList {
  items: GalgameCharacter[];
  total: number;
  total_relation?: string;
}

export interface GalgameAppearance {
  object?: string;
  voices?: { id: string; display_name: string }[];
  work_summary: GalgameWorkSummary;
}

export interface GalgameAppearancePage {
  items: GalgameAppearance[];
  next_cursor?: string | null;
}

export interface GalgameEngine {
  id: string;
  display_name: string;
  latin?: string | null;
  localized?: Record<string, GalgameLocalizedText>;
  aliases?: string[];
  description?: string;
  catalog_work_count?: number;
  catalog_rater_count?: number;
  catalog_rated_work_count?: number;
}

export interface GalgameEngineList {
  items: GalgameEngine[];
  total: number;
  total_relation?: string;
}

export interface GalgameStaff {
  id: string;
  display_name: string;
  latin?: string | null;
  localized?: Record<string, GalgameLocalizedText>;
  lang?: string | null;
  photo?: GalgameImage | null;
  gender?: string | null;
  birth_year?: number | null;
  birth_month?: number | null;
  birth_day?: number | null;
  intros?: {
    locale: string;
    value: string;
    is_machine?: boolean;
  }[];
  links?: { site: string; url: string }[];
  siblings?: unknown[];
}

export interface GalgameStaffList {
  items: GalgameStaff[];
  total: number;
  total_relation?: string;
}

export interface GalgameCredit {
  object?: string;
  work_summary: GalgameWorkSummary;
  characters?: { id: string; display_name: string }[];
  credit_roles?: { role_key: string; display_name: string }[];
}

export interface GalgameCreditPage {
  items: GalgameCredit[];
  next_cursor?: string | null;
}

export interface GalgameWalkthroughSection {
  key: string;
  title: string;
  localized?: Record<string, { value: string }>;
  character_keys?: string[];
}

export interface GalgameWalkthrough {
  id: string;
  work_id: string;
  is_nsfw?: boolean;
  has_in_game_route_hints?: boolean;
  source_site?: string;
  source_page_url?: string;
  source_author?: string;
  source_updated_date?: string;
  text_lang?: string;
  chart_characters?: {
    key: string;
    source_name?: string;
    catalog_character?: {
      id: string;
      catalog_name?: { display_name: string };
    };
  }[];
  ending_count?: number;
  save_count?: number;
  segment_count?: number;
  updated_at?: string;
  chart?: {
    route_sections?: GalgameWalkthroughSection[];
    chart_legend?: {
      text?: string;
      localized?: Record<string, { value: string }>;
    }[];
    entry_points?: {
      key: string;
      label?: string;
      localized?: Record<string, { value: string }>;
    }[];
  };
}

export interface GalgameWalkthroughPage {
  items: GalgameWalkthrough[];
  next_cursor?: string | null;
}

export interface GalgameWebsiteCategory {
  id: string;
  slug: string;
  label: string;
}

export interface GalgameWebsiteTag {
  id: string;
  slug: string;
  label: string;
  level?: number;
  description?: string;
}

export interface GalgameWebsite {
  id: string;
  host: string;
  title: string;
  description?: string;
  icon?: GalgameImage | null;
  external_icon_url?: string | null;
  website_category?: GalgameWebsiteCategory | null;
  is_nsfw?: boolean;
  state?: string;
  score?: number;
  language?: string;
  urls?: string[];
  founded?: string | null;
  website_tags?: GalgameWebsiteTag[];
  view_count?: number;
  like_count?: number;
  favorite_count?: number;
  comment_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface GalgameWebsitePage {
  items: GalgameWebsite[];
  next_cursor?: string | null;
}

export interface GalgameWebsiteCategoryList {
  items: GalgameWebsiteCategory[];
  total?: number;
}
