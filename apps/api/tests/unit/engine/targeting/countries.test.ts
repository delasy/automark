import { targetCountries, targetLocations, targetRegions } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  countriesIn,
  countryOfField,
  countryOfPlace,
  isTargetedCountry,
} from "../../../../src/engine/targeting/countries.js";

describe("the country of a place", () => {
  it.each([
    ["Berlin, Germany", "DE"],
    ["Germany", "DE"],
    ["  berlin ,  GERMANY  ", "DE"],
    ["Berlin, Berlin, Deutschland", "DE"],
    ["San Francisco, California, United States", "US"],
    ["Austin, Texas, USA", "US"],
    ["New York, U.S.", "US"],
    ["London, England, United Kingdom", "GB"],
    ["Leeds, UK", "GB"],
    ["Praha, Czech Republic", "CZ"],
    ["İstanbul, Türkiye", "TR"],
    ["Ciudad de México, México", "MX"],
    ["Amsterdam, The Netherlands", "NL"],
    ["Warsaw, PL", "PL"],
    ["Kraków, Lesser Poland, PL", "PL"],
    ["Sydney, NSW, AU", "AU"],
    ["Boston, MA, US", "US"],
    ["Toronto, ON, CA", "CA"],
    ["Winnipeg, MB, CA", "CA"],
    ["Berlin, BE, DE", "DE"],
    ["São Paulo, SP, BR", "BR"],
    ["Bengaluru, KA, IN", "IN"],
    ["Zürich, ZH, CH", "CH"],
    ["Amsterdam, NH, NL", "NL"],
    ["Shenzhen, GD, CN", "CN"],
    ["Canada, CA", "CA"],
    ["Munich, Germany, DE", "DE"],
    ["Skopje, North Macedonia", "MK"],
    ["Singapore", "SG"],
    ["Singapore, Singapore", "SG"],
    ["Kowloon, Hong Kong", "HK"],
    ["Luxembourg, Luxembourg, Luxembourg", "LU"],
    ["Panama City, Panama, Panama", "PA"],
    ["Guadalajara, Mexico", "MX"],
    ["San Juan, Puerto Rico", "PR"],
    ["Abidjan, Cote d'Ivoire", "CI"],
    ["Port of Spain, Trinidad & Tobago", "TT"],
  ])("reads %j as %s", (place, country) => {
    expect(countryOfPlace(place)).toBe(country);
  });

  it.each([
    ["nothing", null],
    ["an empty text", ""],
    ["only separators", " , ,"],
    ["a city", "Springfield"],
    ["a state of the United States", "Austin, TX"],
    ["a state that shares its code with Canada", "San Francisco, CA"],
    ["a state that shares its code with Germany", "Wilmington, DE"],
    ["a state that shares its code with India", "Gary, IN"],
    ["a state that shares its code with Malta", "Billings, MT"],
    ["a province that shares its code with the Netherlands", "St. John's, NL"],
    ["a province that shares its code with Benin", "Beijing, BJ"],
    ["a province that shares its code with Ecuador", "East London, EC"],
    ["a state that shares its code with Saudi Arabia", "Adelaide, SA"],
    ["a part of the United Kingdom that shares its code with Nicaragua", "Belfast, NI"],
    ["a shared code alone", "CA"],
    ["a shared code twice", "Boston, MA, MA"],
    ["a district and a city before a shared code", "Back Bay, Boston, MA"],
    ["many places before a shared code", "Hollywood, Los Angeles, Los Angeles County, CA"],
    ["the name of a state before a shared code", "Los Angeles, California, CA"],
    ["the name of a region before a shared code", "Munich, Bavaria, DE"],
    ["a county before a shared code", "Boise, Ada County, ID"],
    ["another state before a shared code", "New York, NY, IL"],
    ["two states whose codes are also Indian", "Nashville, TN, IN"],
    ["two provinces whose codes are also Dutch", "Moncton, NB, NL"],
    ["a short name of a city before a shared code", "Santa Monica, LA, CA"],
    ["a short name of a city with three letters", "Boston, BOS, MA"],
    ["a number before a shared code", "Boston, 617, MA"],
    ["a region in small letters", "Toronto, on, CA"],
    ["the region two parts before a shared code", "BE, Berlin, DE"],
    ["the country two parts before a shared code", "Germany, Berlin, DE"],
    ["the name of another country before a shared code", "Peru, IN"],
    ["two places with a slash", "Berlin / London, UK"],
    ["two places with countries", "Berlin, Germany | London, UK"],
    ["a move", "Berlin → London, UK"],
    ["cities that end in Singapore", "London, New York, Singapore"],
    ["cities that end in a city's own code", "Tokyo, Shanghai, HK"],
    ["cities that end in a city and its country", "London, New York, Hong Kong, China"],
    ["cities that end in Luxembourg", "Paris, Geneva, Luxembourg"],
    ["cities that end in Monaco", "Nice, Cannes, Monaco"],
    ["cities that end in San Marino", "Bologna, Rimini, San Marino"],
    ["cities that end in Mexico", "Madrid, Bogotá, México"],
    ["cities that end in Panama", "Miami, Bogotá, Panamá"],
    ["cities that end in Guatemala", "Miami, Lima, Guatemala"],
    ["cities that end in Kuwait", "Dubai, Riyadh, Kuwait"],
    ["cities that end in Djibouti", "Nairobi, Addis Ababa, Djibouti"],
    ["the region or the country Macedonia", "Thessaloniki, Macedonia"],
    ["the state or the country Niger", "Minna, Niger"],
    ["the state or the country Georgia", "Atlanta, Georgia"],
    ["Georgia alone", "Georgia"],
    ["a country that is not at the end", "Germany, Remote"],
    ["two countries", "Germany, France"],
    ["a country before the code of another one", "Paris, France, Texas, US"],
    ["a name that only contains a country", "Greater Germany Region"],
    ["a small two-letter word", "somewhere, de"],
    ["a region", "Europe"],
    ["remote work", "Remote, Worldwide"],
    ["a very long text", "x".repeat(20_000)],
    ["the start of a pattern", "(((, [a-z"],
  ])("does not know %s", (_, place) => {
    expect(countryOfPlace(place)).toBeNull();
  });

  it("reads every country of the list by its name, but two that are also a state", () => {
    const unread = targetCountries.filter(({ code, name }) => countryOfPlace(name) !== code);

    expect(unread.map(({ name }) => name)).toEqual(["Georgia", "Niger"]);
  });

  it("keeps the more exact answer for a place that is part of another country", () => {
    expect(countryOfPlace("San Juan, Puerto Rico, US")).toBe("PR");
    expect(countryOfPlace("San Juan, PR, US")).toBe("PR");
    expect(countryOfPlace("San Juan, Puerto Rico, PR")).toBe("PR");
    expect(countryOfPlace("Kowloon, HK, CN")).toBe("HK");
    expect(countryOfPlace("Kowloon, HK")).toBe("HK");
    expect(countryOfPlace("Central, Hong Kong, China")).toBe("HK");
    expect(countryOfPlace("China, Hong Kong")).toBeNull();
  });
});

describe("the country field of a company", () => {
  it.each([
    ["US", "US"],
    ["de", "DE"],
    [" GE ", "GE"],
    ["United States of America", "US"],
    ["Germany", "DE"],
    ["Georgia", null],
    ["ZZ", null],
    ["Berlin, Germany", null],
    ["", null],
    [null, null],
  ])("reads %j as %s", (field, country) => {
    expect(countryOfField(field)).toBe(country);
  });
});

describe("the chosen places", () => {
  it("means one country by a country, and every country of it by a region", () => {
    expect(countriesIn("Germany").map(({ code }) => code)).toEqual(["DE"]);
    expect(countriesIn("North America").map(({ code }) => code)).toEqual(["US", "CA"]);
    expect(countriesIn("Atlantis")).toEqual([]);
    expect(targetLocations.filter((location) => countriesIn(location).length === 0)).toEqual([]);
  });

  it.each([
    ["DE", ["Germany"], true],
    ["DE", ["Europe"], true],
    ["DE", ["France", "North America"], false],
    ["PR", ["United States"], true],
    ["PR", ["Latin America"], true],
    ["US", ["Puerto Rico"], false],
    ["HK", ["China"], true],
    ["DE", [], false],
  ])("answers whether %s is within %j", (country, locations, expected) => {
    expect(isTargetedCountry(country, locations)).toBe(expected);
  });

  it("includes every country in its own region, and never reads more than one country", () => {
    fc.assert(
      fc.property(fc.constantFrom(...targetCountries), ({ code, name, region }) => {
        expect(isTargetedCountry(code, [region])).toBe(true);
        expect(isTargetedCountry(code, [name])).toBe(true);
      }),
    );
    expect(targetRegions.flatMap(countriesIn)).toHaveLength(targetCountries.length);
  });

  it("answers any text without failing", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (text) => {
        const country = countryOfPlace(text);
        expect(country === null || targetCountries.some(({ code }) => code === country)).toBe(true);
      }),
    );
  });
});
