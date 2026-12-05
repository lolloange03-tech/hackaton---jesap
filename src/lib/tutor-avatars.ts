const TUTOR_PHOTO_MAP: Record<string, string> = {
  "giulia ferretti": "/images/tutor-giulia.jpg",
  "marco de santis": "/images/tutor-marco.jpg",
  "sofia conti": "/images/tutor-sofia.jpg",
  "luca moretti": "/images/tutor-luca.jpg",
};

export function getTutorPhoto(name: string): string | null {
  return TUTOR_PHOTO_MAP[name.trim().toLowerCase()] ?? null;
}
