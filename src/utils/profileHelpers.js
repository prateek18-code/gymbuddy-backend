// Small helpers shared by profile, posts, snaps and discovery.

export const calculateAge = (dateOfBirth) => {
  if (!dateOfBirth) return null;

  const today = new Date();
  const dob = new Date(dateOfBirth);
  let age = today.getFullYear() - dob.getFullYear();

  const birthdayPassed =
    today.getMonth() > dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() >= dob.getDate());

  if (!birthdayPassed) age--;

  return age;
};

// Haversine distance in km between two [lng, lat] pairs
export const distanceKm = (a, b) => {
  if (
    !Array.isArray(a) || a.length !== 2 ||
    !Array.isArray(b) || b.length !== 2
  ) {
    return null;
  }

  const rad = (deg) => deg * (Math.PI / 180);
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;

  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;

  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

// "  New   Delhi " -> { city: "New Delhi", cityKey: "new delhi" }
export const normalizeCity = (value) => {
  const city = String(value).trim().replace(/\s+/g, " ");
  return { city, cityKey: city.toLowerCase() };
};

// Detect the real image type from its first bytes (never trust the client's mimetype alone)
export const detectImageType = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  if (
    buffer.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    )
  ) {
    return "image/png";
  }

  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
};
