import { LogoMark, Wordmark } from "@/components/ui";

// Plain-language starting texts. The owner should review them with a lawyer before publishing.
const privacy = [
  ["Qué datos guardamos", "Tu nombre de usuario, correo, foto de perfil, la descripción que escribas, las fotos que subes a las misiones, los audios o pistas que subes a GuayGo Música, tus mensajes, tus amigos y tus puntos. Si entras con Google o Apple recibimos tu nombre, correo e identificador de esa cuenta."],
  ["Dónde se guardan", "En Google Firebase (Firestore y Firebase Authentication), con acceso protegido por reglas de seguridad y cifrado en tránsito (HTTPS/TLS)."],
  ["Para qué los usamos", "Solo para que el juego funcione: mostrar tus fotos a tu liga para que las validen, calcular el ranking, reproducir y compartir música dentro de la comunidad, avisarte de novedades y permitir el chat. No vendemos tus datos ni mostramos publicidad personalizada."],
  ["Fotos, audio y ubicación", "Al subir una foto la comprimimos en tu teléfono y eliminamos sus metadatos (incluida la ubicación GPS). El micrófono solo se usa si decides grabar audio o notas de voz dentro de la app. Tus fotos las ve tu liga; tu galería la ve cualquiera, o solo tus amigos si activas el perfil privado."],
  ["Eliminación de cuenta y tus derechos", "Puedes editar tu perfil cuando quieras y eliminar tu cuenta directamente en la app desde Ajustes → Eliminar mi cuenta. También puedes solicitar la eliminación escribiendo a mayraworkdrive@gmail.com desde el correo asociado a tu cuenta. Al eliminarla borramos tu perfil, fotos, audios, amistades y puntos de forma permanente."],
  ["Menores", "GuayGo es para personas de 13 años o más. No recopilamos intencionalmente datos de menores de 13 años."],
  ["Contacto", "Para cualquier duda sobre privacidad, soporte o eliminación de datos, escríbenos a mayraworkdrive@gmail.com."],
];
const terms = [
  ["Juega limpio", "Las fotos deben ser tuyas y tomadas para la misión. Votar de forma honesta es parte del juego."],
  ["Respeto", "No se permite acoso, insultos, discriminación, contenido sexual, violento o ilegal. Puedes reportar y bloquear a cualquier usuario."],
  ["Seguridad", "Las misiones de encuentro se hacen en lugares públicos. Cuida tu seguridad y la de los demás; nunca hagas algo peligroso por puntos."],
  ["Moderación", "Revisamos los reportes y podemos borrar contenido o suspender cuentas que incumplan estas normas."],
  ["Puntos", "Los puntos no tienen valor monetario. Podemos ajustar puntos obtenidos con trampas."],
  ["Cambios", "Podemos actualizar estos términos; te avisaremos dentro de la app si hay cambios importantes."],
];

const childSafety = [
  ["Política de tolerancia cero (CSAE / CSAM)", "GuayGo mantiene una política estricta de tolerancia cero contra cualquier forma de abuso sexual infantil, explotación sexual infantil (CSAE) o material de abuso sexual infantil (CSAM). Cualquier contenido, mensaje, foto o audio que involucre o promueva explotación o abuso de menores está estrictamente prohibido."],
  ["Requisitos de edad", "GuayGo está dirigida exclusivamente a personas de 13 años o más. No permitimos cuentas ni recopilación intencional de datos de menores de 13 años."],
  ["Reportes dentro de la app y moderación", "Todos los usuarios pueden reportar cualquier publicación, foto, pista de audio, mensaje o perfil directamente dentro de la app GuayGo usando el botón Reportar, así como bloquear inmediatamente a otros usuarios. Nuestro equipo revisa los reportes de seguridad infantil con máxima prioridad, elimina el contenido y suspende de forma permanente las cuentas infractoras."],
  ["Cumplimiento legal y notificación a autoridades", "Cumplimos con todas las leyes aplicables de seguridad infantil. Cuando detectamos o recibimos reportes verificados de CSAM o CSAE, preservamos la evidencia pertinente y lo notificamos a las autoridades competentes y organismos especializados (incluyendo NCMEC cuando corresponda)."],
  ["Contacto de seguridad infantil", "Si deseas reportar un problema relacionado con la seguridad de menores o consultar nuestras prácticas en GuayGo, escríbenos directamente a mayraworkdrive@gmail.com."],
];

export default function LegalPage() {
  const path = window.location.pathname;
  const isPrivacy = path.startsWith("/privacidad");
  const isChildSafety = path.startsWith("/seguridad-infantil");
  const items = isChildSafety ? childSafety : isPrivacy ? privacy : terms;
  const heading = isChildSafety
    ? "Estándares de seguridad infantil (GuayGo)"
    : isPrivacy
      ? "Política de privacidad"
      : "Términos y normas de la comunidad";
  return (
    <div className="min-h-dvh bg-canvas">
      <div className="max-w-2xl mx-auto px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-12">
        <a href="/" className="flex items-center gap-2"><LogoMark size={34} /><Wordmark className="text-2xl" /></a>
        <h1 className="text-3xl font-extrabold mt-6">{heading}</h1>
        <p className="text-muted mt-1">Última actualización: diciembre de 2026</p>
        <div className="mt-6 space-y-5">
          {items.map(([t, d]) => (
            <section key={t} className="card p-5">
              <h2 className="font-bold text-lg">{t}</h2>
              <p className="text-muted mt-1 leading-relaxed">{d}</p>
            </section>
          ))}
        </div>
        <button onClick={() => (window.history.length > 1 ? window.history.back() : (window.location.href = "/"))} className="mt-8 font-semibold text-brand-600">← Volver</button>
      </div>
    </div>
  );
}
