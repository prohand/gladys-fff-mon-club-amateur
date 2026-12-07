# FFF – mon club amateur

Siga en Gladys su club de fútbol amateur francés: el próximo partido de cada equipo, los últimos resultados y la clasificación, leídos en la web de la Federación Francesa de Fútbol (FFF). Inspirada en la integración de Home Assistant del mismo nombre, según el modelo de FFHandball.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **FFF – mon club amateur** y haga clic en **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

1. En [fff.fr](https://www.fff.fr/3-les-clubs/index.html), busque su club y abra su página. El **número del club** está en la dirección: `…/competition/club/503959-u-s-hindisheim/…` → `503959`.
2. En la pestaña **Configuración** de la integración, introduzca ese número (también puede pegar la dirección completa).
3. Opcional: el **intervalo de actualización** (30 minutos por defecto, 10 minutos como mínimo) y el **recordatorio de partido** (24 horas antes del saque inicial por defecto).
4. Guarde y haga clic en **Probar el número del club**: la integración muestra el nombre del club, su número de equipos y de partidos por jugar.

No hace falta ninguna cuenta: los calendarios y resultados de la FFF son públicos. La integración necesita internet (servicio en línea) y solo concierne a clubes franceses.

## Dispositivos

En la pestaña **Descubrimiento** aparece cada equipo del club inscrito esta temporada («HINDISHEIM US – Senior 1», «HINDISHEIM US – U13 2»…). Añada los que sigue. Cada equipo ofrece:

| Función                       | Contenido                                                                  |
| ----------------------------- | -------------------------------------------------------------------------- |
| Próximo partido               | texto, p. ej. `dim. 13/12 15:00 · vs ERSTEIN FC` (`vs` en casa, `@` fuera) |
| Días hasta el próximo partido | 0 el día del partido, 1 la víspera…                                        |
| Último resultado              | texto, p. ej. `3-1 @ ERSTEIN FC` (goles del equipo primero)                |
| Goles marcados / encajados    | del último partido                                                         |
| Puesto / puntos               | en el grupo del campeonato, cuando la FFF lo publica                       |

Los valores se vuelven a leer al intervalo elegido, para todos los equipos a la vez.

## Escenas y paneles

**Disparadores** (tarjeta «FFF – mon club amateur» del editor de escenas):

- **Resultado de partido publicado**: se publicó el resultado final de un partido. Filtros: equipo, resultado (victoria, empate, derrota), en casa o fuera. Variables: equipo, rival, marcador, goles marcados, goles encajados, competición.
- **Partido próximo**: una vez por partido, las horas configuradas antes del saque inicial. Filtros: equipo, en casa o fuera. Variables: equipo, rival, saque inicial, campo, competición, horas restantes.
- **Partido reprogramado**: un partido próximo cambia de fecha u hora, o se aplaza. Filtros: equipo, tipo de cambio. Variables: equipo, rival, saque inicial anterior y nuevo, competición.

En su primer arranque, la integración toma la temporada en curso como punto de partida: no repite los resultados antiguos. Después recuerda (en `/data`) lo que ya anunció, incluso tras un reinicio.

**Acciones**:

- **Actualizar los partidos del club**: lee ahora mismo la web de la FFF. Salidas: número de equipos, número de partidos por jugar.
- **Leer el próximo partido de un equipo**: salidas rival, local/visitante, saque inicial (fecha ISO y texto), días restantes, campo, competición y «partido encontrado».
- **Leer el último resultado de un equipo**: salidas rival, marcador, goles marcados y encajados, resultado (`win`, `draw`, `loss`), competición y «resultado encontrado».

Ejemplo: cada sábado a las 9, «Leer el próximo partido» del equipo Senior 1 y luego enviar un mensaje «Partido {{rival}} {{saque inicial (texto)}} en {{campo}}».

**Widget «Partidos del club»**: los próximos partidos (con un enlace a la ficha del partido en la web de la FFF), los últimos resultados en verde, gris o rojo, y un botón **Actualizar**. Ajuste opcional: un equipo, para mostrar solo ese.

## Límites

- Los datos vienen de la API pública, no documentada, de la web fff.fr: la FFF puede cambiarla o limitar su acceso. Si rechaza una solicitud, el estado de conexión de la integración lo indica; reintenta cada 5 minutos y conserva los últimos datos.
- La clasificación solo existe para los campeonatos; las copas y encuentros de jóvenes no la tienen.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-fff-mon-club-amateur/issues).
