import {
  Column,
  Entity,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from "typeorm";
import { Country } from "./country.entity";
import { Service } from "./service.entity";
import { Tag } from "./tag.entity";

@Entity({ name: "environments" })
export class Environment {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: "varchar", length: 100 })
  name!: string;

  @Column({ type: "varchar", length: 20 })
  kind!: string;

  @Column({ name: "country_id", type: "int", nullable: true })
  countryId!: number | null;

  @ManyToOne(() => Country, (country) => country.environments, { nullable: true })
  @JoinColumn({ name: "country_id" })
  country!: Relation<Country> | null;

  @OneToMany(() => Service, (service) => service.environment)
  services!: Relation<Service[]>;

  @ManyToMany(() => Tag, (tag) => tag.environments)
  @JoinTable({
    name: "environment_tags",
    joinColumn: { name: "environment_id", referencedColumnName: "id" },
    inverseJoinColumn: { name: "tag_id", referencedColumnName: "id" },
  })
  tags!: Relation<Tag[]>;
}
