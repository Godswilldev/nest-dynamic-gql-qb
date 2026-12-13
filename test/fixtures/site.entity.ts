import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, type Relation } from "typeorm";
import { Region } from "./region.entity";

@Entity({ name: "sites" })
export class Site {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: "varchar", length: 100 })
  name!: string;

  @ManyToOne(() => Region, (region) => region.sites)
  @JoinColumn([
    { name: "region_country_code", referencedColumnName: "countryCode" },
    { name: "region_code", referencedColumnName: "code" },
  ])
  region!: Relation<Region>;
}
