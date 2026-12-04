export type Note = {
  id: string;
  owner_id: string;
  title: string;
  body: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
};

export type Appointment = {
  id: string;
  owner_id: string;
  title: string;
  details: string;
  starts_at: string;
  remind_minutes: number;
  notified: boolean;
  done: boolean;
  created_at: string;
};

export type UserSettings = {
  owner_id: string;
  siri_token: string;
  display_name: string;
  timezone: string;
  created_at: string;
};
