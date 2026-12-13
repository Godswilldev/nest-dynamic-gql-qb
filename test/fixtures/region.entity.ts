import { Column, Entity, OneToMany, PrimaryColumn, type Relation } from "typeorm";
import { Site } from "./site.entity";

// Composite primary key: list relations keyed on it are not supported and must fail loudly.
@Entity({ name: "regions" })
export class Region {
  @PrimaryColumn({ name: "country_code", type: "varchar", length: 2 })
  countryCode!: string;

  @PrimaryColumn({ type: "varchar", length: 10 })
  code!: string;

  @Column({ type: "varchar", length: 100 })
  name!: string;

  @OneToMany(() => Site, (site) => site.region)
  sites!: Relation<Site[]>;
}
