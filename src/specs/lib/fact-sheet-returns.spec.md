# Spec: fact-sheet-returns

**Archivo:** `src/lib/fact-sheet-returns.ts`
**Creada:** 2026-12-27
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Lee la tabla "Rentabilidad histórica del portafolio" de la ficha y calcula lo que un modelo suele interpretar mal: la variación real de los periodos menores a un año (la ficha los publica en efectivo anual) y si el portafolio superó a su benchmark.

---

## API Pública

```typescript
interface PeriodReturn {
    period: 'Mes' | 'Trimestre' | 'Año corrido' | '1 año' | '5 años';
    annualized: number;                  // efectivo anual de la ficha, en porcentaje: -10.47
    actual: number | null;               // variación real del periodo; null en '1 año' y '5 años'
    benchmarkAnnualized: number | null;  // null si la ficha no trae benchmark
    benchmarkActual: number | null;
}
interface FactSheetReturns { cutoff: string; periods: PeriodReturn[] } // cutoff: AAAA-MM-DD
```

### `parseFactSheetReturns(text: string): FactSheetReturns | null`

Texto real de una ficha con benchmark y de una sin él (`-` es un dato ausente; las columnas vienen pegadas):

```
Noviembre 30 de 2026                          Noviembre 30 de 2026
Rentabilidad histórica del portafolio*        Rentabilidad histórica del portafolio*
PortafolioBenchmark                           PortafolioBenchmark
Mes-10.47%2.81%                               Mes-10.47%-
Trimestre8.49%20.84%                          Trimestre8.49%-
1 año32.52%45.23%                             1 año--
5 años25.66%33.30%                            5 años--
Año corrido29.72%38.04%                       Año corrido--
```

**Postcondiciones:**
- MUST retornar los periodos en este orden, omitiendo los que no tengan dato del portafolio: `Mes`, `Trimestre`, `Año corrido`, `1 año`, `5 años`
- MUST tomar la fecha de corte de la primera línea con la forma `<Mes> <día> de <año>`, en español y sin distinguir mayúsculas
- MUST calcular `actual = ((1 + annualized/100)^(días/365) - 1) * 100`, redondeado a 2 decimales, donde `días` va desde el cierre anterior hasta la fecha de corte: fin del mes anterior para `Mes`, fin del tercer mes anterior para `Trimestre` y 31 de diciembre anterior para `Año corrido`. Con corte 2026-11-30 son 30, 91 y 334 días: -10.47% → -0.90%, 8.49% → 2.05%, 29.72% → 26.88%. Comprobado con los valores diarios que publica Skandia (-0,90%, 2,05% y 26,89%; la diferencia viene del redondeo de la ficha)
- MUST calcular `benchmarkActual` igual
- MUST omitir un periodo que solo tenga dato del benchmark: en `1 año-45.23%` el guion es el dato ausente del portafolio, porque la fila siempre trae dos columnas
- MUST leer solo las filas entre el título de esta tabla y el de "Volatilidad histórica", que repite los nombres de los periodos
- MUST retornar `null` si no existe la tabla, no hay fecha de corte válida o ningún periodo tiene dato

### `formatFactSheetReturns(returns: FactSheetReturns): string`

**Descripción:** Lista en markdown para el prompt y para mostrar al usuario. Sin tablas: la app no las muestra.

**Postcondiciones:**
- MUST empezar con `**Rentabilidades de la ficha al AAAA-MM-DD** (calculadas a partir de la ficha técnica):` y una línea en blanco
- MUST escribir una línea por periodo:
  - Menor a un año: `- **Mes:** -0,90% real (la ficha lo muestra anualizado: -10,47%)`
  - `1 año` y `5 años`: `- **5 años:** 25,66% efectivo anual`
- MUST agregar a la línea, si hay benchmark, la comparación entre valores del mismo tipo (reales con reales, anuales con anuales): `. Benchmark: 0,23%. **Por debajo por 1,13 puntos**`, o `**Por encima por X puntos**`, o `**Igual al benchmark**` si la diferencia redondeada es 0
- MUST terminar con la línea `- Sin benchmark en la ficha.` si ningún periodo lo tiene
- MUST usar coma decimal y siempre 2 decimales

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| parse: orden de los periodos, omitiendo los que no tienen dato | `src/lib/fact-sheet-returns.test.ts` | `"should read a real fact sheet with benchmark"`, `"should read a real fact sheet without benchmark and omit the periods without data"`, `"should omit a period that only has benchmark"` | COVERED |
| parse: valores negativos en ambas columnas | `src/lib/fact-sheet-returns.test.ts` | `"should read negative values in both columns"` | COVERED |
| parse: fecha de corte de la primera línea, sin distinguir mayúsculas | `src/lib/fact-sheet-returns.test.ts` | `"should read a cutoff date in %s without distinguishing case"`, `"should use the first cutoff date"` | COVERED |
| parse: MUST calcular `actual` y `benchmarkActual` con los días de cada periodo | `src/lib/fact-sheet-returns.test.ts` | `"should read a real fact sheet with benchmark"`, `"should calculate the actual returns of a cutoff in %s"` | COVERED |
| parse: MUST leer solo las filas de esta tabla | `src/lib/fact-sheet-returns.test.ts` | `"should ignore the volatility table, which repeats the periods"`, `"should ignore rows before the title of the table"` | COVERED |
| parse: MUST retornar `null` sin tabla, sin fecha válida o sin datos | `src/lib/fact-sheet-returns.test.ts` | `"should return null when %s"` | COVERED |
| format: encabezado, línea en blanco y una línea por periodo | `src/lib/fact-sheet-returns.test.ts` | `"should write the header, a blank line and one line per period with its benchmark"` | COVERED |
| format: comparación con el benchmark entre valores del mismo tipo | `src/lib/fact-sheet-returns.test.ts` | `"should write the header, a blank line and one line per period with its benchmark"`, `"should say that the portfolio is above the benchmark comparing %s values"`, `"should say that the portfolio is equal to the benchmark when the difference is 0"` | COVERED |
| format: `- Sin benchmark en la ficha.` si ningún periodo lo tiene | `src/lib/fact-sheet-returns.test.ts` | `"should end with a notice when no period has benchmark"`, `"should not add the notice when only some periods have benchmark"` | COVERED |
| format: coma decimal y 2 decimales | `src/lib/fact-sheet-returns.test.ts` | `"should write the header, a blank line and one line per period with its benchmark"`, `"should not add the notice when only some periods have benchmark"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-27 | Spec inicial creada |
