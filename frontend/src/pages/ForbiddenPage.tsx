// «Нет доступа» (единый стиль Login/Forbidden, Pre.Dev-67): панель радиус 12 + контур.
export default function ForbiddenPage() {
  return (
    <section className="login">
      <h1>Нет доступа</h1>
      <p>Раздел доступен только администратору.</p>
    </section>
  );
}
