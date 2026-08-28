export interface Clan {
  id: string;
  name: string;
  tag: string;
  badgeUrl: string;
  profileUrl: string;
  description?: string;
}

export interface RuleItem {
  number: string;
  title: string;
  description: string;
}

export interface NewsItem {
  id: string;
  title: string;
  badge: string;
  imageUrl: string;
}

export interface SocialLink {
  name: string;
  url: string;
  icon: string;
}
