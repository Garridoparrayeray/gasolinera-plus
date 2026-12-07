<?php

namespace Services;

class OpeningHours
{
    private const DAY_CODES = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
    private const DAY_NAMES = [1 => 'el lunes', 2 => 'el martes', 3 => 'el miércoles', 4 => 'el jueves', 5 => 'el viernes', 6 => 'el sábado', 7 => 'el domingo'];
    // Las mismas palabras que HOURS_TEXT en js/country.js: la ficha que pinta el servidor y la que pinta la app dicen lo mismo.
    private const WEEK_WORDS = [
        'es' => ['to' => ' a ', 'and' => ' y ', 'h24' => '24 horas', 'closed' => 'cerrado', 'every' => 'Todos los días', 'days' => ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']],
        'pt' => ['to' => ' a ', 'and' => ' e ', 'h24' => '24 horas', 'closed' => 'fechado', 'every' => 'Todos os dias', 'days' => ['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo']],
        'fr' => ['to' => ' au ', 'and' => ' et ', 'h24' => '24 h/24', 'closed' => 'fermé', 'every' => 'Tous les jours', 'days' => ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']],
        'it' => ['to' => ' alle ', 'and' => ' e ', 'h24' => 'h24', 'closed' => 'chiuso', 'every' => 'Tutti i giorni', 'days' => ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica']],
        'eu' => ['to' => '–', 'and' => ' eta ', 'h24' => '24 orduz', 'closed' => 'itxita', 'every' => 'Egunero', 'days' => ['astelehena', 'asteartea', 'asteazkena', 'osteguna', 'ostirala', 'larunbata', 'igandea']],
    ];

    public static function isAlwaysOpen(string $horarioRaw): bool
    {
        $normalized = self::normalize($horarioRaw);
        if ($normalized === '') {
            return false;
        }
        if (str_contains($normalized, '24H') || str_contains($normalized, '24 H')) {
            return true;
        }
        $ranges = self::parseRanges($normalized);
        if ($ranges === null) {
            return false;
        }
        $fullDays = [];
        foreach ($ranges as $range) {
            if ($range['fromMinutes'] === 0 && $range['toMinutes'] >= 1439) {
                foreach ($range['days'] as $day) {
                    $fullDays[$day] = true;
                }
            }
        }
        return count($fullDays) === 7;
    }

    public static function isOpenAt(string $horarioRaw, \DateTime $when): ?bool
    {
        $normalized = self::normalize($horarioRaw);
        if ($normalized === '') {
            return null;
        }
        if (self::isAlwaysOpen($horarioRaw)) {
            return true;
        }
        $ranges = self::parseRanges($normalized);
        if ($ranges === null) {
            return null;
        }
        return self::openRangeAt($ranges, $when) !== null;
    }

    public static function describe(string $horarioRaw, \DateTime $when): array
    {
        $normalized = self::normalize($horarioRaw);
        if ($normalized === '') {
            return ['estado' => 'desconocido', 'texto' => 'Horario no disponible', 'raw' => $horarioRaw];
        }
        if (self::isAlwaysOpen($horarioRaw)) {
            return ['estado' => 'abierto', 'texto' => 'Abierto 24 horas', 'raw' => $horarioRaw];
        }
        $ranges = self::parseRanges($normalized);
        if ($ranges === null) {
            return ['estado' => 'desconocido', 'texto' => $horarioRaw, 'raw' => $horarioRaw];
        }

        $openRange = self::openRangeAt($ranges, $when);
        if ($openRange !== null) {
            return ['estado' => 'abierto', 'texto' => 'Abierto, cierra a las ' . self::formatMinutes($openRange['toMinutes']), 'raw' => $horarioRaw];
        }

        $next = self::nextOpening($ranges, $when);
        if ($next === null) {
            return ['estado' => 'cerrado', 'texto' => 'Cerrado ahora', 'raw' => $horarioRaw];
        }
        $time = self::formatMinutes($next['minutes']);
        if ($next['offset'] === 0) {
            return ['estado' => 'cerrado', 'texto' => 'Cerrado, abre a las ' . $time, 'raw' => $horarioRaw];
        }
        if ($next['offset'] === 1) {
            return ['estado' => 'cerrado', 'texto' => 'Cerrado, abre mañana a las ' . $time, 'raw' => $horarioRaw];
        }
        return ['estado' => 'cerrado', 'texto' => 'Cerrado, abre ' . self::DAY_NAMES[$next['weekday']] . ' a las ' . $time, 'raw' => $horarioRaw];
    }

    public static function specification(string $horarioRaw): array
    {
        $names = [1 => 'Monday', 2 => 'Tuesday', 3 => 'Wednesday', 4 => 'Thursday', 5 => 'Friday', 6 => 'Saturday', 7 => 'Sunday'];
        if (self::isAlwaysOpen($horarioRaw)) {
            return [['@type' => 'OpeningHoursSpecification', 'dayOfWeek' => array_values($names), 'opens' => '00:00', 'closes' => '23:59']];
        }
        $ranges = self::parseRanges(self::normalize($horarioRaw));
        if ($ranges === null) {
            return [];
        }
        $specification = [];
        foreach ($ranges as $range) {
            $closes = self::formatMinutes($range['toMinutes']);
            if ($range['toMinutes'] >= 1439) {
                $closes = '23:59';
            }
            $specification[] = [
                '@type' => 'OpeningHoursSpecification',
                'dayOfWeek' => array_map(fn($day) => $names[$day], $range['days']),
                'opens' => self::formatMinutes($range['fromMinutes']),
                'closes' => $closes,
            ];
        }
        return $specification;
    }

    /**
     * El horario de la semana por líneas, agrupando los días seguidos con el mismo horario: lo mismo que
     * GPCountry.weeklyHours en el navegador. Vacío si no se entiende o si abre las 24 horas todos los días.
     */
    public static function weekly(string $horarioRaw, string $lang): array
    {
        $perDay = self::spansPerDay($horarioRaw);
        if ($perDay === null || $perDay === array_fill(0, 7, null) || $perDay === array_fill(0, 7, ['24H'])) {
            return [];
        }
        $words = self::WEEK_WORDS['es'];
        if (isset(self::WEEK_WORDS[$lang])) {
            $words = self::WEEK_WORDS[$lang];
        }
        $lines = [];
        $day = 0;
        while ($day < 7) {
            $last = $day;
            while ($last + 1 < 7 && $perDay[$last + 1] === $perDay[$day]) {
                $last++;
            }
            $first = mb_strtoupper(mb_substr($words['days'][$day], 0, 1)) . mb_substr($words['days'][$day], 1);
            $label = $first;
            if ($day === 0 && $last === 6) {
                $label = $words['every'];
            } elseif ($last === $day + 1) {
                $label = $first . $words['and'] . $words['days'][$last];
            } elseif ($last > $day + 1) {
                $label = $first . $words['to'] . $words['days'][$last];
            }
            $value = $words['closed'];
            if ($perDay[$day] !== null) {
                $spans = [];
                foreach ($perDay[$day] as $span) {
                    if ($span === '24H') {
                        $span = $words['h24'];
                    }
                    $spans[] = $span;
                }
                $value = implode($words['and'], $spans);
            }
            $lines[] = ['label' => $label, 'value' => $value];
            $day = $last + 1;
        }
        return $lines;
    }

    /** Las franjas de cada día de lunes a domingo («07:00–21:00» o «24H»; null si cierra), o null si no se entiende. */
    private static function spansPerDay(string $horarioRaw): ?array
    {
        $normalized = self::normalize($horarioRaw);
        if ($normalized === '') {
            return null;
        }
        $perDay = array_fill(0, 7, null);
        foreach (explode(';', $normalized) as $block) {
            $block = trim($block);
            if ($block === '') {
                continue;
            }
            if (!preg_match('/^([LMXJVSD])(?:-([LMXJVSD]))?\s*:\s*(.+)$/u', $block, $blockMatch)) {
                return null;
            }
            $spans = [];
            foreach (preg_split('/\s+Y\s+/u', $blockMatch[3]) as $span) {
                $span = trim($span);
                if ($span === '24H' || $span === '24 H') {
                    $spans[] = '24H';
                    continue;
                }
                if (!preg_match('/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/', $span, $timeMatch)) {
                    return null;
                }
                $spans[] = sprintf('%02d:%s–%02d:%s', (int)$timeMatch[1], $timeMatch[2], (int)$timeMatch[3], $timeMatch[4]);
            }
            $from = array_search($blockMatch[1], self::DAY_CODES, true);
            $to = $from;
            if ($blockMatch[2] !== '') {
                $to = array_search($blockMatch[2], self::DAY_CODES, true);
            }
            $day = $from;
            for ($step = 0; $step < 7; $step++) {
                $perDay[$day] = $spans;
                if ($day === $to) {
                    break;
                }
                $day = ($day + 1) % 7;
            }
        }
        return $perDay;
    }

    private static function normalize(string $raw): string
    {
        return mb_strtoupper(trim($raw), 'UTF-8');
    }

    private static function parseRanges(string $normalized): ?array
    {
        $ranges = [];
        foreach (explode(';', $normalized) as $block) {
            $block = trim($block);
            if ($block === '') {
                continue;
            }
            if (!preg_match('/^([LMXJVSD])(?:-([LMXJVSD]))?\s*:\s*(.+)$/', $block, $blockMatch)) {
                return null;
            }
            $toDay = $blockMatch[1];
            if ($blockMatch[2] !== '') {
                $toDay = $blockMatch[2];
            }
            $days = self::dayRange($blockMatch[1], $toDay);
            if ($days === null) {
                return null;
            }
            foreach (preg_split('/\s+Y\s+/u', trim($blockMatch[3])) as $span) {
                if (!preg_match('/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/', trim($span), $timeMatch)) {
                    return null;
                }
                $ranges[] = [
                    'days' => $days,
                    'fromMinutes' => ((int)$timeMatch[1]) * 60 + (int)$timeMatch[2],
                    'toMinutes' => ((int)$timeMatch[3]) * 60 + (int)$timeMatch[4],
                ];
            }
        }
        if (empty($ranges)) {
            return null;
        }
        return $ranges;
    }

    private static function dayRange(string $fromCode, string $toCode): ?array
    {
        $fromIdx = array_search($fromCode, self::DAY_CODES, true);
        $toIdx = array_search($toCode, self::DAY_CODES, true);
        if ($fromIdx === false || $toIdx === false) {
            return null;
        }
        $days = [];
        $i = $fromIdx;
        while (true) {
            $days[] = $i + 1;
            if ($i === $toIdx) {
                break;
            }
            $i = ($i + 1) % 7;
        }
        return $days;
    }

    private static function openRangeAt(array $ranges, \DateTime $when): ?array
    {
        $weekday = (int)$when->format('N');
        $yesterday = (($weekday + 5) % 7) + 1;
        $minutesNow = ((int)$when->format('H')) * 60 + (int)$when->format('i');

        foreach ($ranges as $range) {
            $overnight = $range['fromMinutes'] > $range['toMinutes'];
            if (in_array($weekday, $range['days'], true)) {
                if (!$overnight && $minutesNow >= $range['fromMinutes'] && $minutesNow < $range['toMinutes']) {
                    return $range;
                }
                if ($overnight && $minutesNow >= $range['fromMinutes']) {
                    return $range;
                }
            }
            if ($overnight && in_array($yesterday, $range['days'], true) && $minutesNow < $range['toMinutes']) {
                return $range;
            }
        }
        return null;
    }

    private static function nextOpening(array $ranges, \DateTime $when): ?array
    {
        $weekday = (int)$when->format('N');
        $minutesNow = ((int)$when->format('H')) * 60 + (int)$when->format('i');

        for ($offset = 0; $offset <= 7; $offset++) {
            $day = (($weekday - 1 + $offset) % 7) + 1;
            $best = null;
            foreach ($ranges as $range) {
                if (!in_array($day, $range['days'], true)) {
                    continue;
                }
                if ($offset === 0 && $range['fromMinutes'] <= $minutesNow) {
                    continue;
                }
                if ($best === null || $range['fromMinutes'] < $best) {
                    $best = $range['fromMinutes'];
                }
            }
            if ($best !== null) {
                return ['offset' => $offset, 'weekday' => $day, 'minutes' => $best];
            }
        }
        return null;
    }

    private static function formatMinutes(int $minutes): string
    {
        return sprintf('%02d:%02d', intdiv($minutes, 60) % 24, $minutes % 60);
    }
}
