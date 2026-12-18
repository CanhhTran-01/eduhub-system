export function RegistrationSeatCount({
  remainingSeats,
}: {
  remainingSeats: number;
}) {
  const availability =
    remainingSeats <= 0
      ? "full"
      : remainingSeats <= 5
        ? "limited"
        : "available";

  return (
    <span className="registration-seat-count" data-availability={availability}>
      {availability === "full" ? "Hết chỗ" : `Còn ${remainingSeats} chỗ`}
    </span>
  );
}
