// Pagina publica -- Politica de Privacidad (RF24 PR-D, RNF8). Server
// Component puro (sin interactividad): renderiza el texto de
// chainpulse/politica-privacidad-chainpulse.md tal cual, salvo los 5
// datos legales que vienen de src/infra/legal/politicaPrivacidad.ts.
//
// Fail-closed (ver ese modulo): mientras falte cualquiera de esos 5
// datos, esta pagina NUNCA muestra el texto legal con huecos ni un dato
// inventado -- muestra un aviso neutro de "en preparacion". Antes de
// activarla en produccion, validar ademas el texto final con el abogado
// que respondio la consulta de Ley 29733 (nota interna del borrador).
import type { Metadata } from "next";
import { datosLegalesCompletos } from "@/infra/legal/politicaPrivacidad";

export const metadata: Metadata = {
  title: "Política de Privacidad — ChainPulse",
};

export default function PoliticaPrivacidadPage() {
  const datos = datosLegalesCompletos();

  if (!datos) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 px-4 py-16">
        <h1 className="text-2xl font-semibold">Política de Privacidad</h1>
        <p className="text-sm text-slate-600">
          Estamos terminando de publicar esta página. Vuelve a intentarlo más
          adelante.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-16 text-sm leading-relaxed text-slate-700">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-slate-900">
          Política de Privacidad de ChainPulse
        </h1>
        <p className="text-xs text-slate-400">
          Versión 1.0 · 16 de septiembre de 2026
        </p>
      </header>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-slate-900">1. Quiénes somos</h2>
        <p>
          ChainPulse es un servicio en línea (SaaS) operado por{" "}
          <strong>{datos.razonSocial}</strong>, con RUC{" "}
          <strong>{datos.ruc}</strong> y domicilio legal en{" "}
          <strong>{datos.domicilioLegal}</strong> (&quot;ChainPulse&quot;,
          &quot;nosotros&quot;). Esta Política de Privacidad explica qué datos
          personales recopilamos a través de nuestro sitio y aplicación web,
          para qué los usamos, con quién los compartimos, cuánto tiempo los
          conservamos y cómo puedes ejercer tus derechos sobre ellos, conforme
          a la Ley N.º 29733, Ley de Protección de Datos Personales del Perú,
          y su Reglamento (Decreto Supremo N.º 003-2013-JUS).
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          2. Qué datos personales recopilamos y cuándo
        </h2>
        <p>
          ChainPulse ofrece un diagnóstico gratuito de cadena de suministro en
          dos pasos:
        </p>
        <p>
          <strong>Resultado macro (sin datos personales).</strong> Si solo
          completas el cuestionario y ves el resultado general, no te pedimos
          ni almacenamos ningún dato que te identifique.
        </p>
        <p>
          <strong>Resultado detallado (con datos de contacto).</strong> Si
          pides ver el desglose completo de tu diagnóstico, te pedimos correo
          electrónico (obligatorio), nombre completo (obligatorio), nombre de
          tu empresa (obligatorio) y teléfono (opcional — no es necesario
          para recibir tu informe y no bloquea el acceso si lo dejas vacío).
        </p>
        <p>
          También registramos, de forma técnica y sin identificarte por tu
          nombre, una huella de origen (una combinación de tu dirección IP y
          características de tu dispositivo) únicamente para prevenir el uso
          abusivo del servicio. Esta huella técnica se elimina
          automáticamente entre 48 y 72 horas después de generarse.
        </p>
        <p>
          Si te registras como cliente de la versión completa de ChainPulse
          (cuenta empresarial), recopilamos además los datos necesarios para
          gestionar esa cuenta: correo, nombre, datos de la empresa y
          credenciales de acceso, bajo un tratamiento independiente del
          descrito arriba (ver Sección 8).
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          3. Para qué usamos tus datos (finalidades)
        </h2>
        <p>
          Te pedimos dos autorizaciones independientes, ninguna marcada por
          defecto — aceptar una no te obliga a aceptar la otra:
        </p>
        <p>
          <strong>1. Envío del informe detallado.</strong> Usamos tu correo,
          nombre, empresa y teléfono (si lo diste) únicamente para generar y
          enviarte tu informe de diagnóstico detallado.
        </p>
        <p>
          <strong>2. Mejora de nuestros algoritmos.</strong> Si lo autorizas
          de forma separada, usamos las respuestas de tu evaluación y tus
          datos de contacto para calibrar y mejorar los algoritmos de
          diagnóstico de ChainPulse con datos reales.
        </p>
        <p>
          En el futuro, ChainPulse podrá ofrecer dos finalidades adicionales,
          cada una con su propio consentimiento independiente y todavía no
          activas: incluir tus respuestas (de forma agregada y anonimizada)
          en estudios de investigación sobre cadenas de suministro, y generar
          estadísticas comerciales de mercado. Ninguna de estas dos
          finalidades está en funcionamiento a la fecha de este documento;
          cuando se activen, se te pedirá un consentimiento específico antes
          de que apliquen a tus datos.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          4. Transferencia internacional de tus datos
        </h2>
        <p>
          Tus datos de contacto se almacenan y procesan en infraestructura en
          la nube administrada por nuestros proveedores de servicios
          tecnológicos Vercel Inc. y Neon Inc., con servidores ubicados en
          Estados Unidos. Al aceptar el primer consentimiento de la Sección
          3, autorizas expresamente esta transferencia internacional. Ambos
          proveedores mantienen compromisos contractuales de confidencialidad
          y seguridad de la información con sus clientes.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          5. Cuánto tiempo conservamos tus datos
        </h2>
        <p>
          Datos del resultado macro: no se conservan, porque nunca se
          recopilan. Datos de contacto del resultado detallado (correo,
          nombre, empresa, teléfono): se conservan de forma indefinida junto
          con tus respuestas, porque los entregaste de forma consciente y con
          aviso previo de para qué se usarían — puedes pedir su eliminación
          en cualquier momento (Sección 7). Huella técnica de origen: se
          elimina automáticamente entre 48 y 72 horas. Registro de qué
          autorización aceptaste y cuándo: se conserva de forma permanente
          como evidencia legal de que el tratamiento fue autorizado, incluso
          si pides la eliminación de tus datos de contacto — a partir de ese
          pedido, este registro queda completamente desvinculado de tu
          identidad y deja de ser un dato personal.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          6. Con quién compartimos tus datos
        </h2>
        <p>
          No vendemos tus datos personales a terceros. Solo los compartimos
          con los proveedores de infraestructura tecnológica necesarios para
          operar el servicio (alojamiento y base de datos, Sección 4),
          sujetos a sus propios compromisos de confidencialidad. Cuando
          publiquemos estadísticas o estudios agregados de mercado, esos
          reportes nunca permitirán identificar a una persona u organización
          en particular — solo se publican combinaciones que agrupan datos
          de al menos 20 organizaciones distintas, con reglas adicionales de
          protección para evitar la reidentificación por descarte.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          7. Tus derechos (derechos ARCO)
        </h2>
        <p>
          Tienes derecho a Acceder, Rectificar, Cancelar (eliminar) y
          Oponerte al tratamiento de tus datos personales, así como a
          revocar en cualquier momento el consentimiento que hayas dado, sin
          necesidad de haber creado una cuenta. Puedes hacerlo tú mismo,
          cuando quieras, desde{" "}
          <a href="/derechos/solicitar" className="underline">
            nuestro canal de retiro y eliminación de datos
          </a>
          , o escribiéndonos a{" "}
          <a href={`mailto:${datos.correoContactoPrivacidad}`} className="underline">
            {datos.correoContactoPrivacidad}
          </a>
          . Atenderemos tu solicitud dentro de un plazo razonable conforme a
          la ley.
        </p>
        <p>
          Si pides la eliminación de tus datos de contacto, eliminaremos tu
          correo, nombre, empresa y teléfono, y conservaremos únicamente un
          registro de auditoría anonimizado y desvinculado de tu identidad,
          con la fecha y versión de las autorizaciones que otorgaste,
          exclusivamente para cumplir nuestras obligaciones legales de
          acreditación ante la autoridad.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          8. Bancos de datos personales
        </h2>
        <p>
          Los datos personales descritos en esta política se organizan en los
          siguientes bancos de datos: &quot;Prospectos y Usuarios Web&quot;
          (datos de visitantes anónimos que solicitan el resultado detallado
          de la evaluación exprés) y &quot;Clientes y Usuarios SaaS&quot;
          (datos de personas que gestionan una cuenta empresarial registrada
          en ChainPulse), ante el Registro Nacional de Protección de Datos
          Personales de la Autoridad Nacional de Protección de Datos
          Personales (ANPD) del Perú. Estado de la inscripción:{" "}
          {datos.estadoInscripcionAnpd}.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          9. Medidas de seguridad
        </h2>
        <p>
          Protegemos tus datos con medidas técnicas y organizativas
          razonables: comunicación cifrada (HTTPS) en todo el sitio,
          controles de acceso y aislamiento entre los datos de distintas
          empresas clientes, registro de trazabilidad de accesos a
          información sensible, y acuerdos de confidencialidad con nuestro
          personal y proveedores.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          10. Menores de edad
        </h2>
        <p>
          ChainPulse está dirigido a empresas y profesionales, no a menores
          de edad. No recopilamos deliberadamente datos de personas menores
          de 18 años.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          11. Cambios a esta política
        </h2>
        <p>
          Podemos actualizar esta Política de Privacidad para reflejar
          cambios en nuestras prácticas o en la normativa aplicable.
          Publicaremos cualquier cambio en esta misma página con su fecha de
          actualización.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-slate-900">12. Contacto</h2>
        <p>
          Para consultas sobre esta política o sobre el tratamiento de tus
          datos, escríbenos a{" "}
          <a href={`mailto:${datos.correoContactoPrivacidad}`} className="underline">
            {datos.correoContactoPrivacidad}
          </a>
          .
        </p>
      </section>
    </main>
  );
}
